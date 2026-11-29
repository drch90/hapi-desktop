import type { Page } from '@playwright/test'
import { expect, test } from './fixtures/desktop'
import { fixtureMessage } from './fake-server'

async function portraitJpeg(page: Page, color: string) {
  const data = await page.evaluate((ink) => {
    const canvas = document.createElement('canvas')
    canvas.width = 420
    canvas.height = 594
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.fillStyle = '#f7f4ed'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.moveTo(70, 490)
    ctx.lineTo(180, 190)
    ctx.lineTo(350, 490)
    ctx.fill()
    ctx.fillStyle = '#79362b'
    ctx.fillRect(340, 505, 30, 45)
    return canvas.toDataURL('image/jpeg').split(',')[1]
  }, color)
  return Buffer.from(data, 'base64')
}

test('conversation Markdown shows runner JPEGs, navigates the gallery and opens the original file', async ({
  desktop,
}, testInfo) => {
  const { server, electron, page, errors } = desktop
  const session = server.sessions.get('design')
  if (!session?.metadata) throw new Error('Missing design session')
  session.metadata.path = '/root'
  const directory = '/root/.gemini/antigravity-cli/brain/fixture'
  const firstPath = directory + '/minimalist.jpg'
  const secondPath = directory + '/poetic.jpg'
  const originalPath = '/root/清风廉洁.jpg'
  const first = await portraitJpeg(page, '#373735')
  server.fileContents.set(firstPath, first)
  server.fileContents.set(secondPath, await portraitJpeg(page, '#73716c'))
  server.fileContents.set(originalPath, first)
  const content = [
    '### 版本一',
    `![清风廉洁](${firstPath})`,
    `**原图文件**：[清风廉洁.jpg](file://${originalPath})`,
    '### 版本二',
    `![清廉高洁](${secondPath})`,
  ].join('\n\n')
  server.messages.set('design', [fixtureMessage('portraits', 1, content)])
  await page.getByTestId('session-design').click()
  const chat = page.getByTestId('chat-design')
  const message = chat.locator('.agent-message')
  const firstImage = message.getByRole('img', { name: '清风廉洁', exact: true })
  const secondImage = message.getByRole('img', { name: '清廉高洁', exact: true })
  await expect.poll(() => firstImage.evaluate((image) => (image as HTMLImageElement).naturalHeight)).toBe(594)
  await expect.poll(() => secondImage.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBe(420)
  await firstImage.click()
  const viewer = page.getByRole('dialog')
  await expect(viewer).toHaveAccessibleName('清风廉洁')
  await viewer.getByRole('button', { name: 'Next image' }).click()
  await expect(viewer).toHaveAccessibleName('清廉高洁')
  await page.keyboard.press('ArrowLeft')
  await expect(viewer).toHaveAccessibleName('清风廉洁')
  await page.keyboard.press('Escape')
  await expect(message.getByRole('button', { name: /清风廉洁/ })).toBeFocused()
  await message.getByRole('button', { name: '复制', exact: true }).click()
  await expect.poll(() => electron.evaluate(({ clipboard }) => clipboard.readText())).toBe(content)

  await message.getByRole('button', { name: '放大阅读', exact: true }).click()
  const reader = page.locator('.content-reader-dialog')
  await reader.getByRole('img', { name: '清廉高洁' }).click()
  const zoomed = page.getByRole('dialog', { name: '清廉高洁', exact: true })
  await expect(zoomed).toContainText('2 / 2')
  await expect(zoomed.getByRole('button', { name: 'Close' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(reader.getByRole('button', { name: /清廉高洁/ })).toBeFocused()
  await page.keyboard.press('Escape')
  await message.getByRole('button', { name: '分享', exact: true }).click()
  const share = page.getByRole('dialog')
  await expect(share.getByRole('img', { name: '清廉高洁', exact: true })).toBeVisible()
  await share.getByRole('button', { name: '复制', exact: true }).last().click()
  // The red seal belongs to the JPEG. Its pixels must survive removal of the
  // interactive preview buttons when exporting the shared message.
  await expect
    .poll(
      () =>
        electron.evaluate(({ clipboard }) => {
          const pixels = clipboard.readImage().toBitmap()
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              Math.abs(pixels[i + 2] - 121) < 4 &&
              Math.abs(pixels[i + 1] - 54) < 4 &&
              Math.abs(pixels[i] - 43) < 4
            )
              return true
          }
          return false
        }),
      { timeout: 20_000 },
    )
    .toBe(true)
  await page.keyboard.press('Escape')
  await message.getByRole('link', { name: '清风廉洁.jpg', exact: true }).click()
  const file = page.getByRole('region', { name: '文件预览' })
  await expect
    .poll(() =>
      file
        .getByRole('img', { name: '清风廉洁.jpg' })
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBe(420)
  expect(server.fileReadPaths).toEqual(expect.arrayContaining([firstPath, secondPath, originalPath]))
  await page.locator('.file-panel header').getByRole('button', { name: '关闭标签页', exact: true }).click()

  await electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 640))
  await page.evaluate(() => window.desktop.updateSettings({ fontSize: 'extra-large', theme: 'light' }))
  for (const layout of ['single-light', 'split-dark']) {
    if (layout === 'split-dark') {
      await page.getByRole('button', { name: '双栏分屏', exact: true }).click()
      await page.evaluate(() => window.desktop.updateSettings({ theme: 'dark' }))
    }
    await firstImage.scrollIntoViewIfNeeded()
    await expect(firstImage).toBeInViewport({ ratio: 0.99 })
    expect(
      await chat.locator('.transcript').evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1)
    await page.screenshot({ path: testInfo.outputPath(layout + '.png'), animations: 'disabled' })
    await firstImage.click()
    await expect(viewer).toHaveAccessibleName('清风廉洁')
    await page.keyboard.press('Escape')
  }
  expect(errors).toEqual([])
})

test('long Markdown previews and Markdown files resolve images against their own directory', async ({
  desktop,
}) => {
  const { server, page, errors } = desktop
  const bytes = await portraitJpeg(page, '#444440')
  server.fileContents.set('art/ink.jpg', bytes)
  server.fileContents.set('docs/art/ink.jpg', bytes)
  server.fileContents.set('docs/notes.md', Buffer.from('![文件插图](./art/ink.jpg)'))
  server.fileDiffs.set('docs/notes.md', '')
  const content = '![长文插图](art/ink.jpg)\n\n[手册](docs/notes.md)\n\n' + '附录。\n\n'.repeat(400)
  server.messages.set('review', [fixtureMessage('long-illustrated-reply', 1, content)])
  await page.getByTestId('session-review').click()
  const message = page.getByTestId('chat-review').locator('.agent-message')
  await message.locator('.content-mode-buttons').getByRole('button', { name: '预览', exact: true }).click()
  const preview = message.getByRole('region', { name: 'Markdown 渲染预览' })
  await preview.getByRole('img', { name: '长文插图' }).click()
  await expect(page.getByRole('dialog', { name: '长文插图' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await preview.getByRole('link', { name: '手册' }).click()
  const file = page.locator('.file-preview')
  await expect
    .poll(() =>
      file.getByRole('img', { name: '文件插图' }).evaluate((el) => (el as HTMLImageElement).naturalWidth),
    )
    .toBe(420)
  expect(server.fileReadPaths).toEqual(expect.arrayContaining(['art/ink.jpg', 'docs/art/ink.jpg']))
  await file.getByRole('button', { name: '源码', exact: true }).click()
  await expect(file.getByRole('img', { name: '文件插图' })).toHaveCount(0)
  expect(errors).toEqual([])
})
