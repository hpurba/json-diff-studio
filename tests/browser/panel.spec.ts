import { expect, test, type Page } from '@playwright/test'

const explorer = (page: Page) =>
  page.getByRole('complementary', { name: 'Change explorer', exact: true })
const inspector = (page: Page) => page.getByRole('region', { name: 'Selection inspector' })
const search = (page: Page) => page.getByRole('textbox', { name: 'Search changes' })

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(inspector(page)).toBeVisible()
})

test('reads and copies a removed long string and its exact pointer', async ({ context, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await search(page).fill('/inventory/Alder Bay/notes')
  const entry = explorer(page).getByTitle('/inventory/Alder Bay/notes', { exact: true })
  await entry.click()
  const detail = inspector(page)
  const value = await detail.getByLabel('Before value', { exact: true }).textContent()
  expect(value).toMatch(/^Use the west receiving entrance.*regional distribution network\.$/)
  await expect(detail.getByLabel('After value', { exact: true })).toHaveText('Missing')
  await expect(detail.getByRole('button', { name: 'Copy After' })).toBeDisabled()
  await detail.getByRole('button', { name: 'Copy Before' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(value)
  await detail.getByRole('button', { name: 'Copy Path' }).click()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('/inventory/Alder Bay/notes')
})

test('opens an entire removed row and copies its structured contents', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await search(page).fill('/inventory/Alder Heights')
  await explorer(page).getByTitle('/inventory/Alder Heights', { exact: true }).click()
  const detail = inspector(page)
  await detail.getByRole('button', { name: 'View full JSON' }).click()
  const value = await detail.getByLabel('Before value', { exact: true }).textContent()
  expect(JSON.parse(value!)).toMatchObject({ status: 'Active', schedule: ['Mon', 'Wed', 'Fri'] })
  await detail.getByRole('button', { name: 'Copy Before' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(value)
})

test('expands exact repeated field transitions and focuses their rows', async ({ page }) => {
  const panel = explorer(page)
  const total = await page.getByTestId('global-count').textContent()
  await panel.getByRole('button', { name: 'Patterns' }).click()
  // Scope from the page so the relative inner locator matches descendants of this group.
  const statusPattern = page
    .locator('.jds-pattern')
    .filter({ has: page.locator('.jds-pattern-trigger').filter({ hasText: '"Pending"' }) })
  await expect(statusPattern).toHaveCount(1)
  await statusPattern.locator('.jds-pattern-trigger').click()
  const rows = statusPattern.locator('[data-event-id]')
  const count = await rows.count()
  expect(count).toBeGreaterThan(1)
  const row = rows.last()
  const pointer = await row.getAttribute('data-event-id')
  await row.click()
  await expect(page.getByTestId('selected-path')).toHaveText(pointer!)
  await expect(inspector(page).getByLabel('After value', { exact: true })).toHaveText('Active')
  await statusPattern.getByRole('button', { name: 'Focus these rows' }).click()
  await expect(page.locator('.jds-table-title small')).toContainText(`${count} rows`)
  await expect(page.getByTestId('global-count')).toHaveText(total!)
  await page.getByRole('button', { name: 'Restore full view' }).click()
  await expect(page.locator('.jds-table-title small')).toContainText('262 rows')
})

test('type filters and list scope preserve the global count and selected values', async ({
  page,
}) => {
  const panel = explorer(page)
  const total = await page.getByTestId('global-count').textContent()
  await panel.getByRole('button', { name: 'Filter change types' }).click()
  for (const kind of ['Modified', 'Added', 'Removed']) {
    await panel.getByRole('checkbox', { name: new RegExp(kind) }).uncheck()
  }
  await page.keyboard.press('Escape')
  await expect(panel.locator('.jds-visible-events')).toHaveText('1 shown')
  await panel.getByTitle('/inventory/Alder Creek/leadDays', { exact: true }).click()
  await expect(inspector(page).getByLabel('Before value', { exact: true })).toHaveText('3')
  await expect(inspector(page).getByLabel('After value', { exact: true })).toHaveText('On request')
  await panel.getByLabel('Change list scope').selectOption('table')
  await expect(panel.locator('.jds-visible-events')).toHaveText('1 shown')
  await expect(page.getByTestId('global-count')).toHaveText(total!)
})

test('shows whitespace differences at a pointer containing an escaped slash', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Demo preset' }).selectOption('edge')
  const pointer = '/records/literal~1name/exact'
  await search(page).fill(pointer)
  await explorer(page).getByTitle(pointer, { exact: true }).click()
  const detail = inspector(page)
  await expect(detail.getByLabel('Before value', { exact: true })).toHaveJSProperty(
    'textContent',
    'a b',
  )
  await expect(detail.getByLabel('After value', { exact: true })).toHaveJSProperty(
    'textContent',
    'a  b',
  )
  await detail.getByRole('button', { name: 'Text differences' }).click()
  await expect(detail.getByLabel('Text differences').locator('ins')).toHaveCount(1)
  await detail.getByRole('checkbox', { name: 'Show whitespace' }).check()
  await expect(detail.getByLabel('After value', { exact: true })).toHaveText('a··b')
  await expect(page.getByTestId('selected-path')).toHaveText(pointer)
})

test('large flat change groups stay bounded and reveal events across page boundaries', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Import snapshots' }).click()
  for (const [side, value] of [
    ['Before', 0],
    ['After', 1],
  ] as const) {
    const records = Object.fromEntries(
      Array.from({ length: 217 }, (_, i) => ['field-' + String(i).padStart(3, '0'), value]),
    )
    const name = side + '-flat.json'
    await page.getByLabel('Import ' + side + ' JSON').setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(records)),
    })
    await expect(page.getByRole('dialog').getByText(name, { exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Close import' }).click()
  const panel = explorer(page)
  await expect(page.getByTestId('global-count')).toHaveText('217 changes')
  await expect(panel.locator('[data-event-id]')).toHaveCount(100)
  await page.getByRole('button', { name: 'Previous change' }).click()
  await expect(page.getByTestId('selected-path')).toHaveText('/field-216')
  await expect(panel.locator('[data-event-id]')).toHaveCount(17)
  await expect(
    panel
      .getByRole('region', { name: 'Grouped changes' })
      .getByTitle('/field-216', { exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await panel.getByRole('button', { name: 'Previous page of entries' }).click()
  await panel.getByTitle('/field-100', { exact: true }).click()
  await expect(page.getByTestId('selected-path')).toHaveText('/field-100')
})
