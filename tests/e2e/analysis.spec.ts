import { expect, type Locator, type Page, test } from '@playwright/test'

// Query analysis, navigation summary, cache and timeline tabs, and the Nuxt DevTools shell, against
// either backend package (DEBUG_BACKEND=clockwork|debugbar).

async function openPanel(page: Page): Promise<Locator> {
  await page.getByTestId('backend-lens-badge').click()
  const panel = page.getByTestId('backend-lens-panel')
  await expect(panel).toBeVisible()
  return panel
}

const row = (panel: Locator, text: string | RegExp) => panel.getByRole('listitem').filter({ hasText: text })

/** SQL of each visible query row; members of an open group sit inside their first query's row. */
const querySql = (panel: Locator) => panel.locator('[data-testid="backend-lens-query"] > [data-testid="backend-lens-sql"]')

/**
 * Query count of the open request, read from the Queries tab label. The Sanctum session adds its own
 * queries on top of a scenario's, so totals are never hard-coded.
 */
async function queryTotal(panel: Locator): Promise<number> {
  const label = await panel.getByTestId('backend-lens-tab-queries').textContent()
  return Number(label?.match(/\d+/)?.[0])
}

test('N+1 is collapsed into its first query and opens indented below it', async ({ page }) => {
  await page.goto('/books')
  await expect(page.locator('main table')).toBeVisible()

  await expect(page.getByTestId('backend-lens-badge-issues')).toBeVisible()
  const panel = await openPanel(page)
  const summary = panel.getByTestId('backend-lens-summary')
  await expect(summary).toContainText('1 N+1')
  await expect(summary.getByTestId('backend-lens-stat-requests')).toHaveAttribute('title', /^\d+ requests?$/)
  await expect(summary.getByTestId('backend-lens-stat-queries')).toHaveAttribute('title', /^\d+ queries, .+ in the database$/)

  const books = row(panel, /GET\/api\/books\d/)
  await expect(books.getByTestId('backend-lens-chip-n-plus-one')).toBeVisible()
  await books.click()

  const issue = panel.getByTestId('backend-lens-issue-n-plus-one')
  await expect(issue).toContainText('30×')
  await expect(panel.getByTestId('backend-lens-issue-source')).toContainText('BookResource.php:29')
  const total = await queryTotal(panel)
  expect(total).toBeGreaterThanOrEqual(31)

  // Collapsed: the 30 author queries are one row carrying the group toggle.
  await expect(querySql(panel)).toHaveCount(total - 29)
  const toggle = panel.getByTestId('backend-lens-group-toggle')
  await expect(toggle).toHaveText(/N\+1 ×30 · show 29 more/)

  // Clicking the issue opens the group right below its first query.
  await issue.click()
  // `has` locators are resolved inside each candidate row, so they start from the page, not the panel.
  const lead = panel.getByTestId('backend-lens-query').filter({ has: page.getByTestId('backend-lens-group-toggle') })
  const members = lead.getByTestId('backend-lens-group-members')
  await expect(members.getByTestId('backend-lens-query')).toHaveCount(29)
  await expect(querySql(panel)).toHaveCount(total)
  await expect(toggle).toHaveText(/· hide/)
  const indent = await members.evaluate(element => Number.parseFloat(getComputedStyle(element).marginLeft))
  expect(indent).toBeGreaterThan(0)

  // A second click on the issue closes the group again, a third one reopens it.
  await expect(issue).toHaveAttribute('aria-expanded', 'true')
  await issue.click()
  await expect(members).toHaveCount(0)
  await expect(issue).toHaveAttribute('aria-expanded', 'false')
  await issue.click()
  await expect(members.getByTestId('backend-lens-query')).toHaveCount(29)

  await toggle.click()
  await expect(members).toHaveCount(0)
  await expect(querySql(panel)).toHaveCount(total - 29)
})

test('eager loading removes the N+1', async ({ page }) => {
  await page.goto('/books')
  await page.getByLabel(/eager-load authors/).check()
  const panel = await openPanel(page)
  const eager = row(panel, '/api/books?eager=1')
  await expect(eager.getByTestId('backend-lens-stat-queries')).toBeVisible()
  await expect(eager.getByTestId('backend-lens-chip-n-plus-one')).toHaveCount(0)
  await eager.click()
  await expect(querySql(panel).filter({ hasText: /from "authors"/i })).toHaveCount(1)
  await expect(panel.getByTestId('backend-lens-group-toggle')).toHaveCount(0)
})

test('duplicate queries are reported with their counts', async ({ page }) => {
  await page.goto('/stats')
  const panel = await openPanel(page)
  const stats = row(panel, '/api/stats')
  await expect(stats.getByTestId('backend-lens-chip-duplicate')).toContainText('2 dup')
  await stats.click()
  const duplicates = panel.getByTestId('backend-lens-issue-duplicate')
  await expect(duplicates).toHaveCount(2)
  await expect(duplicates.filter({ hasText: '3×' })).toContainText(/count\(\*\).*"books"/i)
  await expect(duplicates.filter({ hasText: '2×' })).toContainText(/count\(\*\).*"authors"/i)

  // Clicking a query's toggle shows its duplicates under that very query, from their own call sites.
  const booksCount = panel.getByTestId('backend-lens-query').filter({
    has: page.getByTestId('backend-lens-group-toggle').filter({ hasText: 'duplicate ×3' }),
  })
  await booksCount.getByTestId('backend-lens-group-toggle').click()
  const members = booksCount.getByTestId('backend-lens-group-members').getByTestId('backend-lens-query')
  await expect(members).toHaveCount(2)
  for (const member of await members.all()) {
    await expect(member).toContainText(/count\(\*\).*"books"/i)
    await expect(member).toContainText('BookController.php:')
  }

  // The summary item and the chip drive the same group: the item closes what the chip opened.
  await duplicates.filter({ hasText: '3×' }).click()
  await expect(members).toHaveCount(0)
})

test('the total time of an issue stays beside its statement in a narrow panel', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 720 })
  await page.goto('/stats')
  const panel = await openPanel(page)
  await row(panel, '/api/stats').click()
  const issue = panel.getByTestId('backend-lens-issues').getByRole('listitem').first()
  const toggle = (await issue.getByTestId('backend-lens-issue-duplicate').boundingBox())!
  const time = (await issue.getByTestId('backend-lens-stat-duration').boundingBox())!
  expect(time.y).toBeLessThan(toggle.y + toggle.height)
  expect(time.x).toBeGreaterThanOrEqual(toggle.x + toggle.width)
})

test('the slow query is flagged', async ({ page }) => {
  await page.goto('/slow')
  const panel = await openPanel(page)
  await expect(row(panel, '/api/slow').getByTestId('backend-lens-chip-slow')).toBeVisible()
})

test('repeated requests in one navigation are summarized', async ({ page }) => {
  await page.goto('/clients')
  await expect(page.locator('main td', { hasText: /^ok$/ })).toHaveCount(6)
  const panel = await openPanel(page)
  await expect(panel.getByTestId('backend-lens-repeated')).toContainText('6× GET /api/stats')
})

test('a long repeated request is truncated, and a click shows a few lines of it', async ({ page }) => {
  await page.goto('/clients')
  await expect(page.locator('main td', { hasText: /^ok$/ })).toHaveCount(6)
  const path = `/api/stats?keys=${'feature.flag.enabled,'.repeat(100)}`
  await page.evaluate(async (url) => {
    await fetch(url)
    await fetch(url)
  }, path)

  const panel = await openPanel(page)
  const chip = panel.getByTestId('backend-lens-repeated').filter({ hasText: 'feature.flag' })
  await expect(chip).toHaveAttribute('title', `GET ${path} was requested 2 times`)
  const size = () => chip.evaluate(element => ({
    width: element.clientWidth,
    height: element.clientHeight,
    clipped: element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight,
  }))

  const collapsed = await size()
  expect(collapsed.width).toBeLessThanOrEqual(360)
  expect(collapsed.clipped).toBe(true)

  await chip.click()
  await expect(chip).toHaveAttribute('aria-expanded', 'true')
  const expanded = await size()
  expect(expanded.height).toBeGreaterThan(collapsed.height * 2)
  // Three lines at most: the 2 KB path is still cut.
  expect(expanded.height).toBeLessThan(collapsed.height * 4)
  expect(expanded.clipped).toBe(true)

  await chip.click()
  await expect(chip).toHaveAttribute('aria-expanded', 'false')
})

test('cache events are listed', async ({ page }) => {
  await page.goto('/cached')
  await expect(page.locator('main pre')).toContainText('"cache_hit": true')
  const panel = await openPanel(page)
  await expect(row(panel, '/api/cached?fresh=1').getByTestId('backend-lens-stat-cache')).toHaveAttribute('title', /cache events?$/)
  await row(panel, '/api/cached?fresh=1').click()
  await panel.getByTestId('backend-lens-tab-cache').click()
  const cache = panel.getByTestId('backend-lens-cache')
  await expect(cache).toContainText('miss')
  await expect(cache).toContainText('write')
  await expect(cache).toContainText('demo:top-books')

  await row(panel, /GET\/api\/cached\d/).click()
  await panel.getByTestId('backend-lens-tab-cache').click()
  await expect(panel.getByTestId('backend-lens-cache')).toContainText('hit')
})

test('the timeline puts queries on the request time axis', async ({ page }) => {
  await page.goto('/books')
  const panel = await openPanel(page)
  await row(panel, /GET\/api\/books\d/).click()
  await panel.getByTestId('backend-lens-tab-timeline').click()
  const total = await queryTotal(panel)
  const timeline = panel.getByTestId('backend-lens-timeline')
  await expect(timeline.locator('.bl-waterfall-query')).toHaveCount(total)
  await expect(timeline.locator('.bl-waterfall-event').first()).toBeVisible()
})

test('a timeline query is highlighted and opens its statement indented below the bar', async ({ page }) => {
  await page.goto('/books')
  const panel = await openPanel(page)
  await row(panel, /GET\/api\/books\d/).click()
  await panel.getByTestId('backend-lens-tab-timeline').click()
  const timeline = panel.getByTestId('backend-lens-timeline')
  const toggle = timeline.getByTestId('backend-lens-timeline-toggle').filter({ hasText: 'from "authors"' }).first()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle.locator('.bl-sql-keyword').first()).toBeVisible()

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const opened = timeline.getByTestId('backend-lens-timeline-query')
  await expect(opened).toHaveCount(1)
  await expect(opened.locator('.bl-sql-keyword').first()).toBeVisible()
  await expect(opened).toHaveCSS('border-left-width', '3px')
  await expect(opened).toHaveCSS('margin-left', '18px')

  await toggle.click()
  await expect(opened).toHaveCount(0)
})

test('the search lists request matches first and matches inside records below them', async ({ page }) => {
  await page.goto('/books')
  const panel = await openPanel(page)
  // Content search needs the records: wait for the prefetched query count.
  await expect(row(panel, /GET\/api\/books\d/).getByTestId('backend-lens-stat-queries')).toHaveAttribute('title', /\d+ queries/)
  const search = panel.getByTestId('backend-lens-search')
  const list = panel.locator('.bl-list')

  // "authors" is a table the N+1 queries of /api/books read, not part of any URL.
  await search.fill('authors')
  await expect(list.getByTestId('backend-lens-search-content')).toBeVisible()
  const match = list.getByTestId('backend-lens-content-match')
  await expect(match).toHaveCount(1)
  await expect(match).toContainText('/api/books')
  await expect(match.getByTestId('backend-lens-search-hits')).toContainText(/\d+ queries/)

  // A request matching by its path is listed above, and not again among content matches.
  await search.fill('books')
  await expect(list.locator('li').first()).toContainText('/api/books')
  await expect(list.getByTestId('backend-lens-content-match').filter({ hasText: '/api/books' })).toHaveCount(0)

  await search.fill('no-such-thing')
  await expect(list).toContainText('No matches.')

  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(row(panel, /GET\/api\/books/)).toHaveCount(1)
  await expect(panel.getByTestId('backend-lens-search-clear')).toHaveCount(0)

  await search.fill('books')
  await panel.getByTestId('backend-lens-search-clear').click({ position: { x: 4, y: 4 } })
  await expect(search).toHaveValue('')
})

test('the DevTools tab page finds the app lens and renders the embedded panel', async ({ page }) => {
  await page.goto('/stats')
  await expect(page.locator('main pre')).toContainText('books')

  // Same nesting as Nuxt DevTools (app → iframe), without DevTools' own authorization flow.
  await page.evaluate(() => {
    const frame = document.createElement('iframe')
    frame.id = 'lens-tab'
    frame.src = '/__backend-lens/'
    frame.style.cssText = 'width: 1200px; height: 600px'
    document.body.appendChild(frame)
  })
  const tab = page.frameLocator('#lens-tab')
  const panel = tab.getByTestId('backend-lens-panel')
  await expect(panel).toBeVisible()
  await expect(tab.getByTestId('backend-lens-badge')).toHaveCount(0)
  await expect(panel.getByRole('listitem').filter({ hasText: '/api/stats' })).toHaveCount(1)

  // Live: a request made by the app appears in the tab.
  await page.evaluate(() => fetch('/api/slow'))
  await expect(panel.getByRole('listitem').filter({ hasText: '/api/slow' })).toHaveCount(1)
})
