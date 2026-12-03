import { mkdir } from 'node:fs/promises'
import { test, expect, type DesktopFixture } from './fixtures/desktop'
import { fixtureSession, fixtureCodexEvent } from './fake-server'

function publishGroup({ server }: DesktopFixture) {
  for (const [id, name] of [
    ['worker-a', '服务端成员甲'],
    ['worker-b', '服务端成员乙'],
  ]) {
    const session = fixtureSession(id, name, 'codex')
    if (!session.metadata) throw new Error('Missing group metadata')
    session.metadata.groupLeaderId = 'design'
    session.thinking = true
    server.sessions.set(id, session)
    server.messages.set(id, [])
    server.emit({ type: 'session-added', sessionId: id, data: session })
  }
}

test('session groups survive filtering, metadata replacement, navigation and narrow translated layouts', async ({
  desktop,
}) => {
  const { page, electron, server, errors } = desktop
  publishGroup(desktop)
  const group = page.locator('[data-group-leader="design"]')
  await expect(group.getByTestId('session-worker-a')).toBeVisible()
  await expect(group.getByTestId('session-worker-b')).toBeVisible()
  await expect(page.getByTestId('sessions-thinking').locator('[data-group-leader="design"]')).toBeVisible()
  await group.getByTestId('session-worker-a').click()
  const chat = page.getByTestId('chat-worker-a')
  await chat.locator('.composer textarea').fill('成员草稿，保持所属会话')
  const collapse = group.getByRole('button', { name: '折叠会话组', exact: true })
  await collapse.focus()
  await page.keyboard.press('Enter')
  await expect(group.getByTestId('session-worker-a')).toBeHidden()
  await group.getByRole('button', { name: '展开会话组', exact: true }).click()
  await expect(group.getByTestId('session-worker-a')).toBeVisible()
  await page.getByLabel('搜索会话', { exact: true }).fill('成员甲')
  await expect(group.getByTestId('session-design')).toBeVisible()
  await expect(group.getByTestId('session-worker-b')).toHaveCount(0)
  const member = server.sessions.get('worker-a')
  if (!member?.metadata) throw new Error('Missing member')
  member.metadata = { ...member.metadata, name: '成员甲 · 已更新' }
  member.metadataVersion++
  server.emit({ type: 'session-updated', sessionId: member.id, data: member })
  await expect(group.getByTestId('session-worker-a')).toContainText('已更新')
  await page.getByLabel('搜索会话', { exact: true }).fill('')
  await expect(group.getByTestId('session-worker-b')).toBeVisible()
  await page.reload()
  await expect(chat.locator('.composer textarea')).toHaveValue('成员草稿，保持所属会话')
  await mkdir('build/upstream-v0370', { recursive: true })
  await electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 640))
  await page.evaluate(() => window.desktop.updateSettings({ fontSize: 'extra-large', theme: 'light' }))
  await group.getByTestId('session-worker-a').click()
  await expect(collapse).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: 'build/upstream-v0370/groups-single-light.png' })
  await page.getByRole('button', { name: '双栏分屏', exact: true }).click()
  await page.locator('.chat-pane').nth(1).click()
  await group.getByTestId('session-worker-b').click()
  await page.evaluate(() => window.desktop.updateSettings({ locale: 'fr', theme: 'dark' }))
  const frenchCollapse = group.getByRole('button', { name: 'Réduire le groupe de sessions', exact: true })
  await frenchCollapse.click()
  await group.getByRole('button', { name: 'Développer le groupe de sessions', exact: true }).click()
  await expect(group.getByTestId('session-worker-a')).toBeVisible()
  await expect(group.getByRole('button', { name: 'Dissoudre le groupe de sessions' })).toBeInViewport({
    ratio: 1,
  })
  await expect
    .poll(() => group.evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
    .toBe(true)
  await page.screenshot({ path: 'build/upstream-v0370/groups-split-fr-dark.png' })
  expect(errors).toEqual([])
})

test('group dissolve reaches hidden members and keeps the leader until failed archives are confirmed', async ({
  desktop,
}) => {
  const { page, server, errors } = desktop
  publishGroup(desktop)
  server.archiveFailures.add('worker-a')
  await page.getByLabel('搜索会话', { exact: true }).fill('成员甲')
  const group = page.locator('[data-group-leader="design"]')
  await expect(group.getByTestId('session-worker-b')).toHaveCount(0)
  await group.getByRole('button', { name: '解散会话组', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '解散会话组', exact: true })
  await expect(dialog).toContainText('全部 3 个活动会话')
  await dialog.getByRole('button', { name: '归档会话组', exact: true }).click()
  await expect(dialog).toContainText('部分成员未能确认归档')
  expect(server.sessions.get('design')?.active).toBe(true)
  expect(server.sessions.get('worker-b')?.active).toBe(false)
  expect(server.requests.filter((request) => request.path === '/api/sessions/design/archive')).toHaveLength(0)
  server.archiveFailures.clear()
  await dialog.getByRole('button', { name: '归档会话组', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(server.sessions.get('design')?.active).toBe(false)
  const archived = server.requests
    .filter((request) => request.path.endsWith('/archive'))
    .map((request) => request.path)
  expect(archived).toEqual([
    '/api/sessions/worker-a/archive',
    '/api/sessions/worker-b/archive',
    '/api/sessions/worker-a/archive',
    '/api/sessions/design/archive',
  ])
  await expect(page.getByTestId('sessions-history').locator('[data-group-leader="design"]')).toBeVisible()
  expect(errors).toEqual([])
})

test('normal sends follow the Hub preference while explicit queues, commands and absent-send retries preserve queue safety', async ({
  desktop,
}) => {
  const { page, server, electron, errors } = desktop
  server.followUpDefault = 'steer'
  server.holdMessages = true
  const session = server.sessions.get('design')
  if (!session) throw new Error('Missing fixture')
  session.thinking = true
  server.emit({ type: 'session-updated', sessionId: session.id, data: session })
  await page.getByTestId('session-design').click()
  const chat = page.getByTestId('chat-design')
  const input = chat.locator('.composer textarea')
  const send = chat.getByRole('button', { name: '发送', exact: true })
  await input.fill('遵循 Hub 的发送策略')
  await send.click()
  await expect(input).toHaveValue('')
  await input.fill('明确排队')
  await chat.getByRole('button', { name: '排队到下一轮', exact: true }).click()
  await expect(chat.getByRole('region', { name: '排队消息', exact: true })).toContainText('明确排队')
  await input.fill('/compact')
  await send.click()
  await expect(input).toHaveValue('')
  const sends = () =>
    server.requests.filter(
      (request) => request.path === '/api/sessions/design/messages' && request.method === 'POST',
    )
  expect(sends().map((request) => request.body.deliveryMode)).toEqual(['default', 'queue', 'queue'])
  server.failSend = 'absent'
  await input.fill('未知送达后保留身份')
  await send.click()
  const check = chat.getByRole('button', { name: '检查送达状态', exact: true })
  await expect(check).toBeEnabled()
  const originalId = sends().at(-1)?.body.localId
  await page.reload()
  await expect(input).toHaveValue('未知送达后保留身份')
  server.failSend = 'none'
  await check.click()
  await chat.getByRole('button', { name: '重试发送', exact: true }).click()
  await expect(input).toHaveValue('')
  expect(sends().at(-1)?.body).toMatchObject({ localId: originalId, deliveryMode: 'queue' })
  await electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 640))
  await page.evaluate(() => window.desktop.updateSettings({ fontSize: 'extra-large', theme: 'dark' }))
  await input.fill('检查发送控件')
  await expect(send).toBeEnabled()
  await expect(send).toBeInViewport({ ratio: 1 })
  await expect(chat.getByRole('button', { name: '排队到下一轮', exact: true })).toBeInViewport({ ratio: 1 })
  await mkdir('build/upstream-v0370', { recursive: true })
  await page.screenshot({ path: 'build/upstream-v0370/followup-send-dark.png' })
  await chat.getByRole('button', { name: '排队到下一轮', exact: true }).click()
  await expect(input).toHaveValue('')
  expect(sends().at(-1)?.body).toMatchObject({ text: '检查发送控件', deliveryMode: 'queue' })
  expect(errors).toEqual([])
})

test('new runner disk readings cross SSE and fit the machine health details in a narrow window', async ({
  desktop,
}) => {
  const { page, server, electron, errors } = desktop
  const machine = server.machines[0]
  if (!machine) throw new Error('Missing machine fixture')
  machine.health = {
    collectedAt: Date.now(),
    cpuCount: 6,
    cpuPercent: 24,
    memoryPercent: 61,
    load1m: 0.6,
    diskTotalBytes: 200 * 1024 ** 3,
    diskUsedBytes: 150 * 1024 ** 3,
    diskAvailableBytes: 40 * 1024 ** 3,
  }
  server.emit({ type: 'machine-updated', machineId: machine.id, data: machine })
  await electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(920, 640))
  await page.evaluate(() => window.desktop.updateSettings({ fontSize: 'extra-large', theme: 'light' }))
  const trigger = page.getByRole('group', { name: '系统健康', exact: true }).first()
  await trigger.hover()
  const panel = page.getByRole('tooltip', { name: '系统健康', exact: true })
  await expect(panel).toContainText('150 GB / 200 GB')
  await expect(panel).toContainText('可用 40 GB')
  await expect(panel).toContainText('0.6 / 6 核')
  await expect(panel).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() => panel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
    .toBe(true)
  await mkdir('build/upstream-v0370', { recursive: true })
  await page.screenshot({ path: 'build/upstream-v0370/disk-health-light.png' })
  expect(errors).toEqual([])
})

test('Codex patch hunks retain file attribution and supported agent discovery hides retired Hermes', async ({
  desktop,
}) => {
  const { page, server, electron, errors } = desktop
  server.hermesAvailable = false
  const largePatch = '@@ -1 +1,3001 @@\n-original()\n' + '+patched()\n'.repeat(3000) + '+END OF PATCH\n'
  server.messages.set('design', [
    fixtureCodexEvent('patch-start', 1, {
      type: 'tool-call',
      callId: 'patch',
      name: 'CodexPatch',
      input: {
        changes: [
          {
            path: '/workspace/a/index.ts',
            kind: { type: 'update' },
            diff: '@@ -1 +1 @@\n-oldFirst()\n+newFirst()\n',
          },
          {
            path: '/workspace/b/index.ts',
            kind: { type: 'update' },
            diff: '@@ -5 +5 @@\n-oldSecond()\n+newSecond()\n',
          },
          { path: '/workspace/large.ts', kind: { type: 'update' }, diff: largePatch },
        ],
      },
    }),
    fixtureCodexEvent('patch-finish', 2, { type: 'tool-call-result', callId: 'patch', output: 'Applied' }),
  ])
  await page.getByTestId('session-design').click()
  const chat = page.getByTestId('chat-design')
  await chat.getByRole('button', { name: /Apply changes/ }).click()
  const details = chat.locator('.tool-expanded-details')
  await expect(details.getByText('/workspace/a/index.ts', { exact: true })).toBeVisible()
  await expect(details.getByText('/workspace/b/index.ts', { exact: true })).toBeVisible()
  await expect(details.getByText('+newFirst()', { exact: true })).toBeVisible()
  await expect(details.getByText('+newSecond()', { exact: true })).toBeVisible()
  const viewer = details.locator('[data-virtual-text-content]')
  await expect(viewer).toHaveCount(1)
  await viewer.getByRole('button', { name: '跳到末尾', exact: true }).click()
  await expect(viewer).toContainText('END OF PATCH')
  await viewer.locator('[data-hapi-code-copy]').click()
  await expect.poll(() => electron.evaluate(({ clipboard }) => clipboard.readText())).toBe(largePatch)
  expect(await viewer.locator('.cm-line').count()).toBeLessThan(200)
  await mkdir('build/upstream-v0370', { recursive: true })
  await page.screenshot({ path: 'build/upstream-v0370/codex-patch-details.png' })
  await page.locator('.sidebar').getByRole('button', { name: '新建会话', exact: true }).click()
  const create = page.getByRole('dialog', { name: '新建会话', exact: true })
  await expect(create.getByLabel('Agent', { exact: true })).toBeEnabled()
  await expect(create.getByRole('option', { name: 'Hermes', exact: true })).toHaveCount(0)
  expect(server.requests.some((request) => request.path.includes('hermes-models'))).toBe(false)
  expect(errors).toEqual([])
})
