import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

for (const width of [320, 360, 390, 768, 1280]) {
  test('Thai shell at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 850 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์', { timeout: 12000 })
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
    const button = page.getByRole('button')
    const box = await button.boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(48)
    expect(Math.abs(box!.x + box!.width / 2 - width / 2)).toBeLessThan(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(await button.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      await page.evaluate(() => {
        const sample = document.createElement('span')
        sample.style.color = 'var(--brand)'
        document.body.append(sample)
        const color = getComputedStyle(sample).color
        sample.remove()
        return color
      }),
    )
    await page.screenshot({ path: info.outputPath('shell.png'), fullPage: true })
    if (width === 390 || width === 1280) {
      const audit = async () =>
        expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([])
      await audit()
      await button.click()
      await audit()
      await page.screenshot({ path: info.outputPath('install.png'), fullPage: true })
      await page.getByRole('button', { name: 'เข้าใจแล้ว' }).click()
    }
  })
}

test('at 200% text size the install guide is still reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await page.getByRole('button').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.getByRole('button', { name: 'เข้าใจแล้ว' }).click()
})
