import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1440, height: 900 } })

test('each comparison shows a loader before revealing every row and field together', async ({
  page,
}) => {
  // Inspect actual paint opportunities. A polling assertion alone could miss a partial first frame.
  await page.addInitScript(() => {
    const reveals: unknown[] = []
    Object.assign(window, { reveals })
    const visible = (el?: Element | null) =>
      el?.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    let sawLoader = false
    let previous: Element | null = null
    function sample() {
      const host = document.querySelector('.jds-grid')
      const viewport = host?.querySelector('.ag-grid-viewport')
      const busy = host?.getAttribute('aria-busy') === 'true'
      const loader = host?.querySelector('.jds-grid-loader[role=status]')
      if (viewport && visible(viewport)) {
        if (viewport !== previous) {
          reveals.push({
            sawLoader,
            busy,
            rows: viewport.querySelectorAll('[role=row][row-id]').length,
            fields: viewport.querySelectorAll('[role=columnheader][col-id^="/"]').length,
            cells: viewport.querySelectorAll('.jds-data-cell .jds-value-text').length,
          })
          previous = viewport
          sawLoader = false
        }
      } else if (busy && visible(loader)) sawLoader = true
      if (reveals.length < 2) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await page.goto('/')
  const reveals = () => page.evaluate(() => Reflect.get(window, 'reveals'))
  const initial = { sawLoader: true, busy: false, rows: 262, fields: 50, cells: 262 * 50 }
  await expect.poll(reveals).toEqual([initial])

  const grid = page.locator('.jds-grid')
  const farCell = grid.locator('[row-id="/inventory/Willow Point"] [col-id="/routingTier"]')
  await expect(farCell).not.toBeInViewport()
  await farCell.scrollIntoViewIfNeeded()
  await expect(farCell).toBeInViewport()
  await expect(grid.locator('[role=gridcell][col-id^="/"]')).toHaveCount(262 * 50)
  await expect(grid.locator('[row-id="/inventory/Alder Bay"] [col-id="/status"]')).toHaveText(
    'Active',
  )

  await page.getByLabel('Demo preset').selectOption('edge')
  await expect.poll(reveals).toEqual([
    initial,
    { sawLoader: true, busy: false, rows: 4, fields: 9, cells: 4 * 9 },
  ])
})

test('hit testing follows the sorted row and moved field, including offscreen fields', async ({
  page,
}) => {
  await page.goto('/')
  const header = page.locator('.ag-header-cell[col-id="jds:row"]')
  await header.click()
  await header.click()
  await expect(header).toHaveAttribute('aria-sort', 'descending')
  const stock = page.locator('.ag-header-cell[col-id="/stock"]')
  await stock.focus()
  await stock.press('Shift+ArrowLeft')
  await expect(stock).toHaveAttribute('aria-colindex', '3') // two pinned utility columns
  const initialWidth = await stock.evaluate((el) => el.getBoundingClientRect().width)
  await stock.press('Alt+ArrowRight')
  await expect
    .poll(() => stock.evaluate((el) => el.getBoundingClientRect().width))
    .toBeGreaterThan(initialWidth)
  const resizedWidth = await stock.evaluate((el) => el.getBoundingClientRect().width)
  const map = page.getByLabel('Interactive change map')
  const rect = await map.boundingBox()
  if (!rect) throw Error('Change map is not visible')
  const axes = await page.locator('.jds-map-caption').innerText()
  const counts = axes.match(/([\d,]+) rows\s*·\s*([\d,]+) fields/)
  if (!counts) throw Error('Expected full displayed axes in the map caption')
  const rowCount = Number(counts[1].replaceAll(',', ''))
  const fieldCount = Number(counts[2].replaceAll(',', ''))
  const x = Math.ceil(rect.x + rect.width / fieldCount / 3)
  const y = Math.ceil(rect.y + 3)
  const sortedIndex = Math.floor(((y - rect.y) * rowCount) / rect.height)
  const row = page.locator('[role=row][row-index="' + sortedIndex + '"]')
  const rowId = await row.getAttribute('row-id')
  expect(rowId).toBeTruthy()
  await page.mouse.click(x, y)
  await expect(page.getByTestId('selected-path')).toHaveText(rowId + '/stock')
  await expect(page.locator('.jds-map-pointer')).toHaveAttribute('data-row-id', rowId!)
  await expect(row.locator('.jds-cell-selected')).toHaveAttribute('col-id', '/stock')

  await page.getByRole('button', { name: 'Field visibility' }).click()
  await page.getByRole('checkbox', { name: 'Stock', exact: true }).uncheck()
  await page.keyboard.press('Escape')
  await expect(stock).toHaveCount(0)
  await expect(page.locator('.jds-map-pointer')).toHaveCount(0)
  await expect(page.getByTestId('selected-path')).toHaveText(rowId + '/stock')
  await page.getByRole('button', { name: 'Restore full view' }).click()
  await expect(stock).toHaveAttribute('aria-colindex', '3')
  await expect(header).toHaveAttribute('aria-sort', 'descending')
  expect(await stock.evaluate((el) => el.getBoundingClientRect().width)).toBe(resizedWidth)
  await expect(page.locator('.jds-map-pointer')).toHaveAttribute('data-column-id', '/stock')

  await page.getByRole('textbox', { name: 'Search changes' }).fill('Follow-up complete')
  await page.getByRole('button', { name: 'Next change' }).click()
  await expect(page.getByTestId('selected-path')).toHaveText('/inventory/Alder Bay/auditNote')
  await expect(
    page.locator('[role=gridcell].jds-cell-selected[col-id="/auditNote"]'),
  ).toBeInViewport()
  await expect(page.locator('.jds-map-pointer')).toHaveAttribute('data-column-id', '/auditNote')
})

test('keyboard focus previews values and Enter pins the path without moving to another row', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const first = page.locator('[role=row][row-id="/inventory/Alder Bay"]')
  await first.locator('[col-id="/status"]').click()
  await page.keyboard.press('ArrowRight')
  const stock = first.locator('[col-id="/stock"]')
  await expect(stock).toBeFocused()
  await expect(
    page.getByRole('tooltip').filter({ hasText: '/inventory/Alder Bay/stock' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('selected-path')).toHaveText('/inventory/Alder Bay/stock')
  await expect(stock).toHaveClass(/jds-cell-selected/)
  await expect(page.locator('.jds-map-pointer')).toHaveAttribute('data-column-id', '/stock')
  expect(await stock.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
})
