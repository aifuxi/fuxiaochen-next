import { env } from 'node:process'
import { expect, test } from '@playwright/test'

const article = {
  path: '/blog/debian-12-server-setup/',
  title: 'Debian 12 服务器初始化：从 APT 换源到开发环境配置',
  bodyQuery: '语法高亮',
  section: '一、国内服务器按需更换 APT 镜像',
}

// 页面结构就绪后，由各用例等待实际要验证的控件和内容。
const navigationOptions = { waitUntil: 'domcontentloaded' } as const

test('可从全站页头用键盘搜索正文、进入结果并关闭弹窗', async ({ page }) => {
  const hydrationWarnings: string[] = []

  page.on('console', (message) => {
    if (
      ['warning', 'error'].includes(message.type()) &&
      /hydration|mismatch/i.test(message.text())
    ) {
      hydrationWarnings.push(message.text())
    }
  })

  await page.goto('/', navigationOptions)
  await expect(page.getByRole('button', { name: '搜索文章' })).toHaveCount(1)

  await page.goto('/blog/debian-12-ssh/', navigationOptions)

  const trigger = page
    .getByRole('banner')
    .locator('astro-island:not([ssr])')
    .getByRole('button', { name: '搜索文章' })

  await expect(trigger).toBeVisible()
  await trigger.press('Enter')

  const dialog = page.getByRole('dialog', { name: '搜索文章' })
  const input = dialog.getByRole('textbox', { name: '搜索关键词' })
  const feedback = dialog.getByRole('status')
  await expect(input).toBeFocused()
  await expect(feedback).toContainText('输入关键词')
  await expect(feedback.locator('.semi-empty .empty-light')).toBeVisible()
  // 精确查询避免 Pagefind 回退到已索引的短前缀。
  await input.fill('"zzznosuchentry"')
  await expect(feedback).toContainText('未找到文章')
  await expect(feedback).toContainText('试试其他关键词')
  await expect(feedback.locator('.semi-empty .empty-light')).toBeVisible()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(feedback.locator('.semi-empty .empty-dark')).toBeVisible()
  await page.emulateMedia({ colorScheme: 'light' })
  await input.fill(article.bodyQuery)

  const result = dialog.getByRole('link', { name: article.title })
  await expect(result).toHaveAttribute('href', article.path)
  await expect(result.locator('.search-result-excerpt mark')).toHaveText(['语法', '高亮'])
  await input.press('Tab')
  await expect(result).toBeFocused()
  await result.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.press('Enter')
  await input.fill('"服务器初始化"')
  await expect(result).toBeVisible()
  await expect(result.locator('.search-result-title mark')).toHaveText('服务器初始化')
  await input.press('Tab')
  await expect(result).toBeFocused()
  await result.press('Enter')
  await page.waitForURL(article.path, navigationOptions)
  expect(hydrationWarnings).toEqual([])
})

test.describe('禁用 JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('从首页导航到文章，正文和目录仍可用', async ({ page }) => {
    await page.goto('/', navigationOptions)

    await page
      .getByRole('navigation', { name: '主导航' })
      .getByRole('link', { name: '文章' })
      .click()

    await page.waitForURL('/blog/', navigationOptions)

    await page.getByRole('link', { name: article.title }).click()
    await page.waitForURL(article.path, navigationOptions)
    await expect(page.getByRole('heading', { level: 1, name: article.title })).toBeVisible()
    await expect(page.locator('.article-body')).toContainText(article.bodyQuery)

    const tocLink = page.getByRole('navigation', { name: '文章目录' }).getByRole('link', {
      name: article.section,
    })

    const anchor = await tocLink.getAttribute('href')
    expect(anchor).toMatch(/^#.+/)
    await tocLink.click()
    expect(decodeURIComponent(new URL(page.url()).hash)).toBe(anchor && decodeURIComponent(anchor))
  })

  test('Mermaid 图表关闭脚本后随系统主题显示', async ({ page }) => {
    await page.goto('/blog/frp-caddy-intranet-https/', navigationOptions)
    const diagrams = page.locator('.article-body figure.article-diagram')
    await expect(diagrams).toHaveCount(2)

    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      const images = diagrams.getByRole('img')
      await expect(images).toHaveCount(2)

      for (const image of await images.all()) {
        await expect(image).toHaveClass(`article-diagram-${colorScheme}`)
        await expect(image).toHaveAccessibleName(/7000/)

        await expect
          .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
          .toBeGreaterThan(0)
      }
    }
  })
})

test.describe('跟随系统暗色', () => {
  test.use({ colorScheme: 'dark', javaScriptEnabled: false })

  test('禁用 JavaScript 时保留暗色主题和控件圆角', async ({ page }) => {
    await page.goto('/release-check-missing-page/', navigationOptions)
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(22, 22, 26)')
    await expect(page.locator('.empty-dark')).toBeVisible()

    await expect(page.getByRole('main').getByRole('link', { name: '返回首页' })).toHaveCSS(
      'border-radius',
      '4px',
    )
  })
})

test('窄屏切换暗色后，文章页面保留主题', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.goto('/', navigationOptions)

  const themeButton = page
    .getByRole('banner')
    .locator('astro-island:not([ssr])')
    .getByRole('button', { name: /主题外观/ })

  await expect(themeButton).toBeVisible()
  await themeButton.press('Enter')
  await page.getByRole('menuitemradio', { name: '暗色', exact: true }).press('Enter')
  await expect(page.locator('body')).toHaveAttribute('theme-mode', 'dark')
  await page.getByRole('link', { name: article.title }).click()
  await page.waitForURL(article.path, navigationOptions)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('body')).toHaveAttribute('theme-mode', 'dark')
})

test('文章元数据、RSS 和站点地图使用同一规范链接', async ({ page, request }) => {
  const site = env.SITE_URL ?? 'https://fuxiaochen.com'
  const canonical = new URL(article.path, site).href
  await page.goto(article.path, navigationOptions)
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical)
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical)

  const structuredData = await page.locator('script[type="application/ld+json"]').textContent()

  expect(JSON.parse(structuredData ?? '')).toMatchObject({
    '@type': 'BlogPosting',
    headline: article.title,
    url: canonical,
  })

  const rss = await request.get('/rss.xml')
  expect(rss.ok()).toBe(true)
  expect(await rss.text()).toContain(`<link>${canonical}</link>`)

  const robots = await request.get('/robots.txt')
  expect(robots.ok()).toBe(true)
  expect(await robots.text()).toContain(`Sitemap: ${new URL('/sitemap-index.xml', site).href}`)

  const sitemapIndex = await request.get('/sitemap-index.xml')
  expect(sitemapIndex.ok()).toBe(true)
  expect(await sitemapIndex.text()).toContain(new URL('/sitemap-0.xml', site).href)

  const sitemap = await request.get('/sitemap-0.xml')
  expect(sitemap.ok()).toBe(true)
  expect(await sitemap.text()).toContain(`<loc>${canonical}</loc>`)
})

test('404 页面返回正确状态并可回到文章列表', async ({ page }) => {
  const response = await page.goto('/release-check-missing-page/', navigationOptions)
  expect(response?.status()).toBe(404)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  await page.getByRole('main').getByRole('link', { name: '浏览文章' }).click()
  await page.waitForURL('/blog/', navigationOptions)
})
