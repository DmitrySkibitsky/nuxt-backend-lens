import { expect, type Locator, type Page, test } from '@playwright/test'

const viewport = { width: 1400, height: 900 }
test.use({ viewport })

const badgeOf = (page: Page) => page.getByTestId('backend-lens-badge')

async function box(locator: Locator) {
  const result = await locator.boundingBox()
  if (!result) {
    throw new Error('element is not visible')
  }
  return result
}

/** Drags the badge so that its centre is released at (x, y). */
async function dragTo(page: Page, x: number, y: number) {
  const start = await box(badgeOf(page))
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 5 })
  await page.mouse.up()
}

test('the badge is dragged to any edge, stays there across reloads and resets', async ({ page }) => {
  await page.goto('/stats')
  await expect(page.getByTestId('backend-lens-badge-issues')).toBeVisible()
  const initial = await box(badgeOf(page))

  await dragTo(page, 20, 300)
  // A drag is not a click.
  await expect(page.getByTestId('backend-lens-panel')).toHaveCount(0)
  const moved = await box(badgeOf(page))
  expect(moved.x).toBeCloseTo(12, 0)
  expect(moved.y + moved.height / 2).toBeCloseTo(300, -1)

  await page.reload()
  await expect(badgeOf(page)).toBeVisible()
  expect((await box(badgeOf(page))).x).toBeCloseTo(12, 0)
  expect((await box(badgeOf(page))).y).toBeCloseTo(moved.y, 0)

  // The panel opens in the corner nearest to the badge, inside the viewport.
  await badgeOf(page).click()
  const panel = page.getByTestId('backend-lens-panel')
  expect(await box(panel)).toMatchObject({ x: 12, y: 12 })

  await panel.getByTestId('backend-lens-settings-toggle').click()
  await panel.getByTestId('backend-lens-settings-badge-reset').click()
  await panel.getByRole('button', { name: 'Close' }).click()
  const reset = await box(badgeOf(page))
  expect(reset.x + reset.width).toBeCloseTo(initial.x + initial.width, 0)
  expect(reset.y).toBeCloseTo(initial.y, 0)
})

test('the badge moves with the arrow keys and stays on screen in a smaller window', async ({ page }) => {
  await page.goto('/stats')
  await expect(page.getByTestId('backend-lens-badge-issues')).toBeVisible()
  const before = await box(badgeOf(page))
  await badgeOf(page).focus()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => Math.round((await box(badgeOf(page))).x)).toBe(Math.round(before.x) - 16)

  await dragTo(page, 1380, 480)
  await page.setViewportSize({ width: 700, height: 400 })
  const small = await box(badgeOf(page))
  expect(small.y).toBeGreaterThanOrEqual(0)
  expect(small.y + small.height).toBeLessThanOrEqual(400)
})

test('the compact badge shows the number of problems and opens up on hover', async ({ page }) => {
  await page.goto('/stats')
  await expect(page.getByTestId('backend-lens-badge-issues')).toBeVisible()
  const full = await box(badgeOf(page))
  await badgeOf(page).click()
  const panel = page.getByTestId('backend-lens-panel')
  await panel.getByTestId('backend-lens-settings-toggle').click()
  await panel.getByTestId('backend-lens-settings-badge-compact').check()

  await page.reload()
  const mark = page.getByTestId('backend-lens-badge-mark')
  await page.mouse.move(10, 10)
  await expect(mark).toHaveText(/^\d+$/)
  await expect(page.getByTestId('backend-lens-badge-requests')).toBeHidden()
  const compact = await box(badgeOf(page))
  expect(compact.width).toBeLessThan(50)
  expect(compact.x + compact.width).toBeCloseTo(full.x + full.width, 0)

  await badgeOf(page).hover()
  await expect(page.getByTestId('backend-lens-badge-requests')).toBeVisible()
  await expect(mark).toBeHidden()

  // It collapses towards the edge it was dropped on.
  await dragTo(page, 1300, 300)
  await page.mouse.move(10, 10)
  await expect(mark).toBeVisible()
  const moved = await box(badgeOf(page))
  expect(moved.x + moved.width).toBeCloseTo(viewport.width - 12, 0)

  await badgeOf(page).click()
  await expect(panel).toBeVisible()
})
