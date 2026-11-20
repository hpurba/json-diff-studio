import { expect, test } from '@playwright/test'

test('a React host controls selection and formats values through the public viewer API', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/controlled.html')
  const selected = page.getByTestId('selected-path')
  await expect(page.getByRole('heading', { name: 'Depot ledger', exact: true })).toBeVisible()
  await expect(selected).toHaveText('/inventory/North Depot/price')
  const north = page.getByRole('row', { name: /^North Depot / })
  const price = north.getByRole('gridcell', { name: 'Modified, $20', exact: true })
  await expect(price).toHaveText('$20')
  await expect(price).toHaveClass(/jds-cell-modified/)
  const detail = page.getByRole('region', { name: 'Selection inspector' })
  await expect(detail.getByLabel('Before value', { exact: true })).toHaveText('19.5')
  await expect(detail.getByLabel('After value', { exact: true })).toHaveText('21')
  const nested = north.getByRole('gridcell', { name: 'Unchanged, Operations', exact: true })
  await expect(nested).toHaveText('Operations')

  await page.getByRole('button', { name: 'Select South Depot price from host' }).click()
  await expect(selected).toHaveText('/inventory/South Depot/price')
  await expect(page.locator('.jds-map-pointer')).toHaveAttribute(
    'data-row-id',
    '/inventory/South Depot',
  )
  await nested.click()
  await expect(page.getByRole('status', { name: 'Host selection' })).toHaveText(
    '/inventory/North Depot/details/owner',
  )
  await expect(selected).toHaveText('/inventory/North Depot/details/owner')
  await expect(page.locator('.jds-map-pointer')).toHaveAttribute('data-column-id', '/details/owner')
  await expect(page.getByTestId('global-count')).toHaveText('3 changes')
})
