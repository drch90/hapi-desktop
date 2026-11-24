import { mkdir } from 'node:fs/promises'
import type { Locator } from '@playwright/test'
import { test, expect } from './fixtures/desktop'

async function expectFullyVisible(locator: Locator) {
  await expect(locator).toBeVisible()
  // Fractional font and scroll metrics can clip 0.125–0.375 CSS px. Measure
  // the actual clipped length, allowing one pixel rather than a percentage.
  await expect
    .poll(() =>
      locator.evaluate(
        (element) =>
          new Promise<number>((resolve) => {
            const observer = new IntersectionObserver(([entry]) => {
              if (!entry) return
              observer.disconnect()
              const bounds = entry.boundingClientRect
              const visible = entry.intersectionRect
              resolve(Math.max(bounds.width - visible.width, bounds.height - visible.height))
            })
            observer.observe(element)
          }),
      ),
    )
    .toBeLessThanOrEqual(1)
}

test('derived work crosses the Hub bridge and updates activity without enabling native steering', async ({
  desktop,
}) => {
  const { page, server, errors } = desktop
  await page.getByTestId('session-design').click()
  const chat = page.getByTestId('chat-design')
  await expect(chat.locator('.composer-status')).toHaveText('空闲')
  await expect(chat.getByRole('checkbox', { name: '将输入翻译成英语' })).toHaveCount(0)
  await chat.locator('.composer textarea').fill('保持草稿')
  const session = server.sessions.get('design')
  if (!session) throw new Error('Missing design fixture')
  session.derivedToolWork = true
  server.emit({
    type: 'session-updated',
    sessionId: session.id,
    data: {
      derivedToolWork: true,
      attachedJob: {
        version: 3,
        value: {
          key: 'build',
          label: 'Build',
          status: 'running',
          startedAt: 1,
          updatedAt: 2,
          heartbeatAt: 2,
          latestRunningHeartbeatAt: 3,
        },
      },
    },
  })
  await expect(chat.locator('.composer-status')).toHaveText('处理中…')
  await expect(chat.locator('.thinking-indicator')).toBeVisible()
  await expect(page.getByTestId('sessions-thinking').getByTestId('session-design')).toHaveAttribute(
    'data-status',
    'thinking',
  )
  await expect(page.getByRole('tab', { name: '桌面工作台 · 界面与交互', exact: true })).toHaveAttribute(
    'aria-description',
    /处理中/,
  )
  await expect(chat.getByRole('button', { name: '优先插入', exact: true })).toHaveCount(0)
  session.derivedToolWork = false
  server.emit({ type: 'session-updated', sessionId: session.id, data: { derivedToolWork: false } })
  await expect(chat.locator('.composer-status')).toHaveText('空闲')
  await expect(page.getByTestId('sessions-active').getByTestId('session-design')).toBeVisible()
  await expect(chat.locator('.thinking-indicator')).toHaveCount(0)
  await expect(chat.locator('.composer textarea')).toHaveValue('保持草稿')
  expect(errors).toEqual([])
})

test('translation settings retain the confirmed value on save failure and while saving', async ({
  desktop,
}) => {
  const { page, server, errors } = desktop
  server.inputTranslation.supported = true
  server.inputTranslation.defaultEnabled = true
  await page.getByTestId('session-design').click()
  const chat = page.getByTestId('chat-design')
  const checkbox = chat.getByRole('checkbox', { name: '将输入翻译成英语' })
  await expect(checkbox).toBeChecked()
  await expect(chat.getByText('Hub 默认设置', { exact: true })).toBeVisible()
  server.inputTranslation.failSave = true
  await checkbox.click()
  await expect(chat.getByRole('alert')).toContainText('无法确认输入翻译设置。')
  await expect(checkbox).toBeChecked()
  server.inputTranslation.failSave = false
  let releaseSave = () => {}
  server.inputTranslation.saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve
  })
  try {
    await checkbox.focus()
    await page.keyboard.press('Space')
    await expect(checkbox).toBeDisabled()
    await expect(checkbox).toBeChecked()
    await expect(chat.getByText('正在保存…', { exact: true })).toBeVisible()
  } finally {
    releaseSave()
    server.inputTranslation.saveGate = null
  }
  await expect(checkbox).not.toBeChecked()
  await expect(checkbox).toBeEnabled()
  await expect(chat.getByRole('alert')).toHaveCount(0)
  await expect(chat.getByText('Hub 默认设置', { exact: true })).toHaveCount(0)
  await chat.locator('.composer textarea').fill('设置更新后仍保留草稿')
  await page.reload()
  await expect(checkbox).not.toBeChecked()
  await expect(chat.locator('.composer textarea')).toHaveValue('设置更新后仍保留草稿')
  expect(
    server.requests.filter(
      (request) => request.method === 'PATCH' && request.path === '/api/sessions/design',
    ),
  ).toHaveLength(2)
  expect(errors).toEqual([])
})

test('translated messages preserve original copy and reading in narrow single and split panes', async ({
  desktop,
}) => {
  const { page, server, electron, errors } = desktop
  server.inputTranslation.supported = true
  server.inputTranslation.defaultEnabled = true
  const original = '  # 保留原文\n\t**符号**与缩进\n\n'
  const sent = '  # Keep the original\n\t**symbols** and indentation\n\n'
  server.inputTranslation.translations.set(original, sent)
  server.messages.set('design', [])
  await page.getByTestId('session-design').click()
  const chat = page.getByTestId('chat-design')
  const input = chat.locator('.composer textarea')
  await expect(chat.getByRole('checkbox', { name: '将输入翻译成英语' })).toBeChecked()
  await input.fill(original)
  await chat.getByRole('button', { name: '发送', exact: true }).click()
  const message = chat.locator('.user-message').filter({ has: page.locator('.message-translation-toggle') })
  await expect(message.locator('.user-text-literal')).toHaveJSProperty('textContent', original)
  await expect(message.getByText('已翻译成英语', { exact: false })).toBeVisible()
  await message.hover()
  await message.getByRole('button', { name: '复制', exact: true }).click()
  await expect.poll(() => electron.evaluate(({ clipboard }) => clipboard.readText())).toBe(original)
  await message.getByRole('button', { name: '显示已发送译文', exact: true }).click()
  await expect(message.locator('.user-text-literal')).toHaveJSProperty('textContent', sent)
  await message.getByRole('button', { name: '放大阅读', exact: true }).click()
  await expect(page.getByRole('dialog').locator('.user-text-literal')).toHaveJSProperty('textContent', sent)
  await page.keyboard.press('Escape')
  await message.getByRole('button', { name: '显示原文', exact: true }).click()

  server.inputTranslation.failTranslation = true
  await input.fill('翻译失败也应保留这条消息')
  await chat.getByRole('button', { name: '发送', exact: true }).click()
  await expect(chat.getByText('翻译失败，已发送原文。', { exact: true })).toBeVisible()
  await input.fill('重载后保留的草稿')
  await page.reload()
  await expect(input).toHaveValue('重载后保留的草稿')
  await expect(message.locator('.user-text-literal')).toHaveJSProperty('textContent', original)
  expect(
    server.requests.filter((request) => request.method === 'POST' && request.path.endsWith('/messages')),
  ).toHaveLength(2)

  await mkdir('build/upstream-v0367', { recursive: true })
  await electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 640))
  await page.evaluate(() => window.desktop.updateSettings({ fontSize: 'extra-large', theme: 'light' }))
  const control = chat.getByRole('checkbox', { name: '将输入翻译成英语' })
  await expectFullyVisible(control)
  await control.focus()
  await page.keyboard.press('Space')
  await expect(control).not.toBeChecked()
  await expect(control).toBeEnabled()
  // A real upward reading gesture pauses auto-follow before inspecting history.
  await chat.locator('.transcript').hover()
  await page.mouse.wheel(0, -600)
  await expect.poll(() => chat.locator('.transcript').evaluate((element) => element.scrollTop)).toBe(0)
  await message
    .locator('.message-translation-toggle')
    .evaluate((element) => element.scrollIntoView({ block: 'center' }))
  const chineseToggle = message.getByRole('button', { name: '显示已发送译文', exact: true })
  await expectFullyVisible(chineseToggle)
  await chineseToggle.click()
  await expect(message.locator('.user-text-literal')).toHaveJSProperty('textContent', sent)
  await message.getByRole('button', { name: '显示原文', exact: true }).click()
  await chineseToggle.hover()
  await page.screenshot({ path: 'build/upstream-v0367/translation-single-light.png' })

  await page.getByRole('button', { name: '双栏分屏', exact: true }).click()
  await page.locator('.chat-pane').nth(1).click()
  await page.getByTestId('session-review').click()
  await page.evaluate(() => window.desktop.updateSettings({ locale: 'fr', theme: 'dark' }))
  const toggle = message.getByRole('button', { name: 'Afficher la traduction envoyée', exact: true })
  await toggle.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await expectFullyVisible(toggle)
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(message.locator('.user-text-literal')).toHaveJSProperty('textContent', sent)
  const copy = message.getByRole('button', { name: 'Copier', exact: true })
  await copy.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await copy.hover()
  await expectFullyVisible(copy)
  await page.screenshot({ path: 'build/upstream-v0367/translation-split-fr-dark.png' })
  await copy.click()
  await expect.poll(() => electron.evaluate(({ clipboard }) => clipboard.readText())).toBe(sent)
  const frenchControl = chat.getByRole('checkbox', { name: 'Traduire la saisie en anglais' })
  await expectFullyVisible(frenchControl)
  await frenchControl.click()
  await expect(frenchControl).toBeChecked()
  await expect(frenchControl).toBeEnabled()
  expect(await chat.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  server.inputTranslation.failSave = true
  await frenchControl.click()
  const translationControl = chat.locator('.input-translation-control')
  await expect(translationControl.getByRole('alert')).toBeVisible()
  await expect(frenchControl).toBeChecked()
  await page.screenshot({ path: 'build/upstream-v0367/translation-error-split-fr-dark.png' })
  const refresh = translationControl.getByRole('button', { name: 'Actualiser', exact: true })
  await expectFullyVisible(refresh)
  await expectFullyVisible(chat.getByRole('button', { name: 'Envoyer', exact: true }))
  const errorDetails = translationControl.locator('.input-translation-error-message')
  await errorDetails.focus()
  await page.keyboard.press('End')
  await expect.poll(() => errorDetails.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await refresh.focus()
  await page.keyboard.press('Enter')
  await expect(translationControl.getByRole('alert')).toHaveCount(0)
  await expect(input).toHaveValue('重载后保留的草稿')
  expect(errors).toEqual([])
})

test('editing a translated queued message restores its original input after cancellation', async ({
  desktop,
}) => {
  const { page, server, errors } = desktop
  server.inputTranslation.supported = true
  server.inputTranslation.defaultEnabled = true
  server.holdMessages = true
  const original = '  修改这条排队消息\n\t保留原文缩进'
  server.inputTranslation.translations.set(original, 'Edit this queued request and preserve indentation')
  await page.getByTestId('session-design').click()
  const chat = page.getByTestId('chat-design')
  const input = chat.locator('.composer textarea')
  await expect(chat.getByRole('checkbox', { name: '将输入翻译成英语' })).toBeChecked()
  await input.fill(original)
  await chat.getByRole('button', { name: '发送', exact: true }).click()
  await expect(chat.locator('.queue-text')).toHaveText(original)
  await page.reload()
  await expect(chat.locator('.queue-text')).toHaveText(original)
  await chat.getByRole('button', { name: '编辑排队消息', exact: true }).click()
  await expect(chat.locator('.queue-item')).toHaveCount(0)
  await expect(input).toHaveValue(original)
  expect(
    server.requests.filter((request) => request.method === 'POST' && request.path.endsWith('/messages')),
  ).toHaveLength(1)
  expect(errors).toEqual([])
})
