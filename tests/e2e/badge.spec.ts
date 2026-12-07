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

test('a badge placed on a desktop stays on screen at phone widths and returns to its place', async ({ page }) => {
  await page.goto('/stats')
  await expect(page.getByTestId('backend-lens-badge-issues')).toBeVisible()
  for (const [x, y] of [[620, 880], [780, 20]] as const) {
    await page.mouse.move(10, 400)
    await dragTo(page, x, y)
    const placed = await box(badgeOf(page))
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 })
      const narrow = await box(badgeOf(page))
      expect(narrow.x).toBeGreaterThanOrEqual(12)
      expect(narrow.x + narrow.width).toBeLessThanOrEqual(width - 12)
    }
    await page.setViewportSize(viewport)
    expect((await box(badgeOf(page))).x).toBeCloseTo(placed.x, 0)
  }
})

test('the strip the badge sits in does not block the page', async ({ page }) => {
  await page.goto('/stats')
  const badge = await box(badgeOf(page))
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.id, [badge.x - 100, badge.y + 10])
  expect(hit).not.toBe('backend-lens-toolbar')
})

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the badge is dragged by touch, and a tap opens the panel', async ({ page }) => {
    await page.goto('/stats')
    await expect(page.getByTestId('backend-lens-badge-issues')).toBeVisible()
    const session = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number, y: number }[]) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints: points })
    const start = await box(badgeOf(page))
    const x = start.x + start.width / 2
    const swipe = async (from: number, to: number) => {
      await touch('touchStart', [{ x, y: from }])
      await touch('touchMove', [{ x, y: (from + to) / 2 }])
      await touch('touchMove', [{ x, y: to }])
      await touch('touchEnd', [])
    }
    const y = start.y + start.height / 2
    const top = async () => Math.round((await box(badgeOf(page))).y)

    // The demo page is wider than a phone, so fixed elements live in a box larger than the screen.
    await swipe(y, y - 100)
    await expect.poll(async () => Math.abs(await top() - (start.y - 100))).toBeLessThanOrEqual(1)
    await swipe(y - 100, 10)
    await expect.poll(top).toBe(12)
    await expect(page.getByTestId('backend-lens-panel')).toHaveCount(0)

    // Chrome swallows a tap that follows a swipe too closely (it only stops the fling).
    await expect(async () => {
      await badgeOf(page).tap({ timeout: 1000 })
      await expect(page.getByTestId('backend-lens-panel')).toBeVisible({ timeout: 500 })
    }).toPass()
  })
})
