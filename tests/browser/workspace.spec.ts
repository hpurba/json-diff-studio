import { expect, test, type Page } from '@playwright/test'
import { compareJson } from '../../src/core'
import { makeFixture } from '../../src/demo/fixtures'

const path = (page: Page) => page.getByTestId('selected-path')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Import snapshots' })
const inspector = (page: Page) => page.getByRole('region', { name: 'Selection inspector' })
async function importSide(
  page: Page,
  side: 'Before' | 'After',
  value: unknown,
  name = side + '.json',
) {
  await dialog(page)
    .getByLabel('Import ' + side + ' JSON')
    .setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(value)),
    })
  await expect(dialog(page).getByText(name, { exact: true })).toBeVisible()
}
test('initial pins, hidden selection, reveal and restore preserve exact path and global count', async ({
  page,
}) => {
  await page.goto('/')
  const total = await page.getByTestId('global-count').innerText()
  await expect(path(page)).toHaveText('/inventory/Alder Bay/status')
  await expect(inspector(page).getByLabel('Before value', { exact: true })).toHaveText('Pending')
  await page.getByRole('button', { name: 'Field visibility' }).click()
  await page.getByRole('checkbox', { name: 'Status', exact: true }).uncheck()
  await page.keyboard.press('Escape')
  await expect(
    inspector(page).getByText('This selection is hidden by the current table view.'),
  ).toBeVisible()
  await expect(page.locator('.ag-header-cell[col-id="/status"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear filters and reveal' }).click()
  await expect(page.locator('.ag-header-cell[col-id="/status"]')).toBeVisible()
  await page.getByRole('button', { name: 'Restore previous view' }).click()
  await expect(page.locator('.ag-header-cell[col-id="/status"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Restore full view' }).click()
  await page.getByRole('button', { name: 'Focus changes', exact: true }).click()
  await expect(page.locator('.jds-map-top')).toContainText('Current view')
  await expect(path(page)).toHaveText('/inventory/Alder Bay/status')
  await expect(page.getByTestId('global-count')).toHaveText(total)
})
test('all navigation visits each canonical event once including structural and positional changes', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByLabel('Demo preset').selectOption('edge')
  const { before, after } = makeFixture('edge')
  const { events } = compareJson(before, after)
  await expect(page.getByTestId('global-count')).toHaveText(events.length + ' changes')
  const initial = await path(page).innerText()
  const index = events.findIndex((e) => e.pointer === initial)
  expect(index).toBeGreaterThanOrEqual(0)
  for (let i = 1; i <= events.length; i++) {
    await page.getByRole('button', { name: 'Next change', exact: true }).click()
    await expect(path(page)).toHaveText(events[(index + i) % events.length].pointer)
  }
  await page.getByRole('button', { name: 'Previous change', exact: true }).click()
  await expect(path(page)).toHaveText(events[(index + events.length - 1) % events.length].pointer)
  await page.getByLabel('Change list scope').selectOption('table')
  await expect(page.locator('.jds-nav-scope')).toContainText('current table')
})
test('independent imports reject malformed input and nonfinite numbers while retaining valid files', async ({
  page,
}) => {
  await page.goto('/')
  const total = await page.getByTestId('global-count').innerText()
  await page.getByRole('button', { name: 'Import snapshots' }).click()
  for (const [text, name] of [
    ['{bad', 'invalid.json'],
    ['{"x":1e999}', 'overflow.json'],
  ]) {
    await dialog(page)
      .getByLabel('Import Before JSON')
      .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
    await expect(dialog(page).getByRole('alert')).toContainText(name)
    await expect(page.getByTestId('global-count')).toHaveText(total)
    await expect(dialog(page).getByText('inventory-before.json', { exact: true })).toBeVisible()
  }
  await importSide(page, 'Before', { inventory: { 'Test depot': { stock: 0 } } })
  await importSide(page, 'After', { inventory: { 'Test depot': { stock: 12 } } })
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('global-count')).toHaveText('1 change')
  await expect(path(page)).toHaveText('/inventory/Test depot/stock')
  await expect(inspector(page)).toContainText('Absolute delta')
  await expect(inspector(page)).not.toContainText('Infinity')
  const storage = await page.evaluate(() => Object.values(localStorage).join(' '))
  expect(storage).not.toContain('Test depot')
})
test('imported tables render past the 500-row limit without paging', async ({ page }) => {
  const records = Object.fromEntries(Array.from({ length: 525 }, (_, i) => [`row-${i}`, { n: i }]))
  await page.goto('/')
  await page.getByRole('button', { name: 'Import snapshots' }).click()
  await importSide(page, 'Before', { records })
  await importSide(page, 'After', { records: { ...records, 'row-0': { n: -1 } } })
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  const grid = page.locator('.jds-grid')
  await expect(grid.locator('.ag-grid-viewport')).toBeVisible()
  await expect(grid.locator('[role=row][row-id]')).toHaveCount(525)
  await expect(grid.locator('[row-id="/records/row-524"] [col-id="/n"]')).toHaveText('524')
})

test('zero-event presets preserve structure and no-match search can be cleared', async ({
  page,
}) => {
  await page.goto('/')
  for (const preset of ['identical', 'reordered']) {
    await page.getByLabel('Demo preset').selectOption(preset)
    await expect(page.getByTestId('global-count')).toHaveText('0 changes')
    await expect(page.getByText('Snapshots match', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Next change' })).toBeDisabled()
  }
  // A new section with an empty filtered view has no first row to render.
  await page.getByRole('button', { name: 'Focus changes', exact: true }).click()
  await page.getByRole('button', { name: 'Select table section' }).click()
  await page.getByRole('button', { name: 'Suppliers /suppliers' }).click()
  await expect(page.locator('.jds-table-title h2')).toHaveText('Suppliers')
  await expect(page.getByText('No rows in the current view')).toBeVisible()
  await expect(page.locator('.jds-grid')).toHaveAttribute('aria-busy', 'false')
  await page.getByRole('button', { name: 'Restore full view' }).click()
  await expect(page.locator('.jds-data-cell').first()).toBeVisible()

  await page.getByLabel('Demo preset').selectOption('dense')
  await page.getByRole('textbox', { name: 'Search changes' }).fill('no-such-field-or-value')
  await expect(page.getByText('No matching changes', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Next change' })).toBeEnabled()
})
test('outside-table metadata, another section and manual object branch remain accessible', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('textbox', { name: 'Search changes' }).fill('/metadata/revision')
  await page.getByRole('button', { name: 'Next change' }).click()
  await expect(path(page)).toHaveText('/metadata/revision')
  await expect(inspector(page)).toContainText('outside the active table')
  await page.getByRole('button', { name: 'Select table section' }).click()
  await page.getByRole('button', { name: 'Suppliers /suppliers' }).click()
  await expect(page.locator('.jds-table-title h2')).toHaveText('Suppliers')
  await page.getByRole('button', { name: 'Select table section' }).click()
  await page.getByRole('checkbox', { name: 'Browse every object branch' }).check()
  await page
    .getByRole('textbox', { name: 'Find section path' })
    .fill('/inventory/Alder Bay/details')
  await page.locator('.jds-menu-scroll button').first().click()
  await expect(page.locator('.jds-table-title h2')).toHaveText('details')
})
test('scalar snapshots and root type replacement keep exact root detail', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Import snapshots' }).click()
  await importSide(page, 'Before', false)
  await importSide(page, 'After', ['north', 'south'])
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('No table-shaped branch', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Inspect root values' }).click()
  await expect(inspector(page).getByLabel('Before value', { exact: true })).toHaveText('false')
  await inspector(page).getByRole('button', { name: 'View full JSON' }).click()
  await expect(inspector(page).getByLabel('After value', { exact: true })).toContainText('"north"')
  await expect(path(page)).toHaveText('"" (root)')
})
test('rapid navigation settles on a single exact destination across list, inspector and map', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('textbox', { name: 'Search changes' })
    .fill('/inventory/Alder Crossing/details')
  const next = page.getByRole('button', { name: 'Next change' })
  for (let i = 0; i < 9; i++) await next.click()
  await expect(path(page)).toHaveText('/inventory/Alder Crossing/details/manager')
  await expect(inspector(page).getByLabel('After value', { exact: true })).toHaveText('Elena Park')
  await expect(page.locator('.jds-map-pointer')).toHaveAttribute('data-column-id', '/details')
  await expect(page.locator('.jds-cell-selected[col-id="/details"]')).toBeInViewport()
})
for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  { width: 320, height: 740 },
]) {
  test('layout, theme and panel interaction at ' + size.width + 'px', async ({ page }, info) => {
    const issues: string[] = []
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') issues.push(m.text())
    })
    await page.setViewportSize(size)
    await page.goto('/')
    await expect(page.getByTestId('selected-path')).toHaveText('/inventory/Alder Bay/status')
    await page.evaluate(() => document.fonts.ready)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(size.width)
    await expect(page.locator('.jds')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('.jds-grid .ag-grid-viewport')).toBeVisible()
    await page.screenshot({ path: info.outputPath('dark.png'), animations: 'disabled' })
    await page.getByRole('button', { name: 'Switch to light theme' }).click()
    await expect(page.locator('.jds')).toHaveAttribute('data-theme', 'light')
    if (size.width < 760) {
      await page.getByRole('button', { name: 'Changes', exact: true }).click()
      await expect(inspector(page)).toBeVisible()
    } else {
      await page.getByRole('button', { name: 'Collapse change panel' }).click()
      await page.getByRole('button', { name: 'Open changes' }).click()
      const separator = page.getByRole('separator', { name: 'Resize change panel' })
      const prior = Number(await separator.getAttribute('aria-valuenow'))
      await separator.focus()
      await separator.press('ArrowLeft')
      await expect(separator).toHaveAttribute('aria-valuenow', String(prior + 12))
    }
    await page.screenshot({ path: info.outputPath('light.png'), animations: 'disabled' })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(size.width)
    await page.reload()
    await expect(page.locator('.jds')).toHaveAttribute('data-theme', 'light')
    expect(issues).toEqual([])
  })
}

test('numeric object keys do not project replacement array elements as record fields', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Import snapshots' }).click()
  await importSide(page, 'Before', {
    records: { depot: { '0': 'original' }, reserve: { '0': 'steady' } },
  })
  await importSide(page, 'After', {
    records: { depot: ['unrelated array element'], reserve: { '0': 'steady' } },
  })
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  const cell = page.locator('[role="row"][row-id="/records/depot"] [role="gridcell"][col-id="/0"]')
  await cell.click()
  await expect(inspector(page).getByLabel('Before value', { exact: true })).toHaveText('original')
  await expect(inspector(page).getByLabel('After value', { exact: true })).toHaveText('Missing')
  await page.getByRole('button', { name: 'Select table section' }).click()
  await page.getByRole('checkbox', { name: 'Browse every object branch' }).check()
  await page.getByRole('textbox', { name: 'Find section path' }).fill('/records/reserve')
  await page.locator('.jds-menu-scroll button').first().click()
  await expect(inspector(page).getByLabel('After value', { exact: true })).toHaveText('Missing')
  await page.getByRole('button', { name: 'Clear filters and reveal' }).click()
  await page.getByRole('button', { name: '1 related change' }).click()
  await inspector(page).getByRole('button', { name: '/records/depot Type changed' }).click()
  await expect(path(page)).toHaveText('/records/depot')
  await expect(inspector(page).getByLabel('After value', { exact: true })).toHaveText('[1 item]')
})
test('tablet overview opens on demand, takes keyboard input and closes with Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Show overview' }).click()
  const overview = page.getByRole('dialog', { name: 'Table overview' })
  await expect(overview).toBeVisible()
  await expect(overview.getByRole('button', { name: 'Collapse overview' })).toBeFocused()
  const map = overview.getByLabel('Interactive change map')
  await map.focus()
  await map.press('ArrowRight')
  await expect(path(page)).toHaveText('/inventory/Alder Bay/stock')
  await map.press('ArrowDown')
  await expect(path(page)).toHaveText('/inventory/Alder Bend/stock')
  await page.keyboard.press('Escape')
  await expect(overview).toBeHidden()
})
