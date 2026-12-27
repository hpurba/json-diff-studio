import { expect, test, type Page } from '@playwright/test'

const zoomOut = (page: Page) => page.getByRole('button', { name: 'Zoom table out', exact: true })
const zoomIn = (page: Page) => page.getByRole('button', { name: 'Zoom table in', exact: true })
const reset = (page: Page) =>
  page.getByRole('button', { name: 'Reset table zoom to 100%', exact: true })

async function tableGeometry(page: Page) {
  return page.locator('.jds-grid .ag-grid-viewport').evaluate((viewport) => {
    const bounds = viewport.getBoundingClientRect()
    const pinned = viewport.querySelector('[role="columnheader"][col-id="jds:count"]')
    if (!pinned) throw new Error('Pinned field-count header is unavailable')
    const header = pinned.getBoundingClientRect()
    // Count only fully visible data cells, excluding the header and two pinned columns.
    const rows = [...viewport.querySelectorAll('[role="row"][row-id]')].filter((row) => {
      const rect = row.getBoundingClientRect()
      return rect.top >= header.bottom - 0.5 && rect.bottom <= bounds.bottom + 0.5
    })
    if (!rows.length) throw new Error('No complete data rows are visible')
    const cells = [...rows[0].querySelectorAll('[role="gridcell"][col-id^="/"]')].filter((cell) => {
      const rect = cell.getBoundingClientRect()
      return rect.left >= header.right - 0.5 && rect.right <= bounds.right + 0.5
    })
    return { rows: rows.length, fields: cells.length }
  })
}

async function surroundingGeometry(page: Page) {
  return page.evaluate(() => {
    return ['.jds-workspace-intro', '.jds-map-canvas', '.jds-inspector', '.jds-appbar'].map(
      (selector) => {
        const element = document.querySelector(selector)
        if (!element) throw new Error('Missing workspace element ' + selector)
        const box = element.getBoundingClientRect()
        return [selector, box.left, box.top, box.width, box.height]
      },
    )
  })
}

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

test('zoom changes the fully visible row and field count while preserving the comparison', async ({
  page,
}) => {
  await page.goto('/')
  const selectedPath = page.getByTestId('selected-path')
  const marker = page.locator('.jds-map-pointer')
  const inspector = page.getByRole('region', { name: 'Selection inspector' })
  const map = page.getByLabel('Interactive change map')
  await expect(marker).toHaveAttribute('data-column-id', '/status')
  await expect(page.getByText('100%', { exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('.jds-grid .ag-grid-viewport')).toBeVisible()
  const normal = await tableGeometry(page)
  const unchangedAreas = await surroundingGeometry(page)
  const globalCount = await page.getByTestId('global-count').innerText()
  const mapScope = await page.locator('.jds-map-caption').innerText()

  for (const percentage of ['85%', '70%']) {
    await zoomOut(page).click()
    await expect(page.getByText(percentage, { exact: true })).toBeVisible()
  }
  await expect(zoomOut(page)).toBeDisabled()
  await expect.poll(async () => (await tableGeometry(page)).rows).toBeGreaterThan(normal.rows)
  await expect.poll(async () => (await tableGeometry(page)).fields).toBeGreaterThan(normal.fields)
  await expect(selectedPath).toHaveText('/inventory/Alder Bay/status')
  await expect(inspector.getByLabel('Before value', { exact: true })).toHaveText('Pending')
  await expect(marker).toHaveAttribute('data-column-id', '/status')
  expect(await surroundingGeometry(page)).toEqual(unchangedAreas)

  // Navigation from the unscaled overview still addresses source paths at low zoom.
  await map.focus()
  await map.press('ArrowRight')
  await expect(selectedPath).toHaveText('/inventory/Alder Bay/stock')
  for (const percentage of ['85%', '100%', '115%', '130%', '150%']) {
    await zoomIn(page).click()
    await expect(page.getByText(percentage, { exact: true })).toBeVisible()
  }
  await expect(zoomIn(page)).toBeDisabled()
  await expect.poll(async () => (await tableGeometry(page)).rows).toBeLessThan(normal.rows)
  await expect.poll(async () => (await tableGeometry(page)).fields).toBeLessThan(normal.fields)
  await expect(selectedPath).toHaveText('/inventory/Alder Bay/stock')
  await expect(marker).toHaveAttribute('data-row-id', '/inventory/Alder Bay')
  await expect(marker).toHaveAttribute('data-column-id', '/stock')
  await expect(inspector.getByLabel('After value', { exact: true })).toHaveText('180')
  await expect(page.locator('.jds-cell-selected[col-id="/stock"]')).toBeInViewport()
  await expect(page.getByTestId('global-count')).toHaveText(globalCount)
  await expect(page.locator('.jds-map-caption')).toHaveText(mapScope, { useInnerText: true })

  await reset(page).click()
  await expect(page.getByText('100%', { exact: true })).toBeVisible()
  await expect.poll(() => tableGeometry(page)).toEqual(normal)

  await page.getByRole('textbox', { name: 'Search changes' }).fill('/inventory/Alder Bay/auditNote')
  await page.getByRole('button', { name: 'Next change' }).click()
  const farCell = page.locator('.jds-cell-selected[col-id="/auditNote"]')
  const fieldIsFullyVisible = async () => {
    if (!(await farCell.count())) return false
    return farCell.evaluate((cell) => {
      const viewport = cell.closest('.ag-grid-viewport')!
      const viewportBounds = viewport.getBoundingClientRect()
      const pinnedBounds = viewport
        .querySelector('[role="columnheader"][col-id="jds:count"]')!
        .getBoundingClientRect()
      const bounds = cell.getBoundingClientRect()
      return bounds.left >= pinnedBounds.right - 1 && bounds.right <= viewportBounds.right + 1
    })
  }
  await expect.poll(fieldIsFullyVisible).toBe(true)
  for (const percent of ['115%', '130%', '150%']) {
    await zoomIn(page).click()
    await expect(page.getByText(percent, { exact: true })).toBeVisible()
    await expect.poll(fieldIsFullyVisible).toBe(true)
    await expect(selectedPath).toHaveText('/inventory/Alder Bay/auditNote')
    await expect(marker).toHaveAttribute('data-column-id', '/auditNote')
  }
})

test('zoom preserves manually resized columns and remembers its percentage on reload', async ({
  page,
}) => {
  await page.goto('/')
  const header = page.locator('[role="columnheader"][col-id="/stock"]')
  const width = () => header.evaluate((element) => element.getBoundingClientRect().width)
  await expect(header).toBeVisible()
  const initial = await width()
  await header.focus()
  await header.press('Alt+ArrowRight')
  await expect.poll(width).toBeGreaterThan(initial)
  const custom = await width()

  await zoomIn(page).click()
  await expect.poll(width).toBeGreaterThan(custom)
  await reset(page).click()
  // Native AG Grid widths are integral CSS pixels.
  await expect.poll(async () => Math.abs((await width()) - custom)).toBeLessThanOrEqual(1)

  await zoomOut(page).click()
  await expect(page.getByText('85%', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('85%', { exact: true })).toBeVisible()
  await expect(page.locator('.jds-cell-selected[col-id="/status"]')).toBeInViewport()
  const restoredRows = (await tableGeometry(page)).rows
  await reset(page).focus()
  await reset(page).press('Enter')
  await expect(page.getByText('100%', { exact: true })).toBeVisible()
  await expect.poll(async () => (await tableGeometry(page)).rows).toBeLessThan(restoredRows)
})

test('zoom stays accessible on a narrow table without causing page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await zoomOut(page).click()
  await expect(page.getByText('85%', { exact: true })).toBeInViewport()
  await expect(zoomIn(page)).toBeInViewport()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390)
  await zoomIn(page).click()
  await expect(page.getByText('100%', { exact: true })).toBeInViewport()
  await expect(page.getByTestId('selected-path')).toHaveText('/inventory/Alder Bay/status')
})
