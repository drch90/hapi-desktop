import type { SessionPatch } from '@hapi/protocol/schemas'
import { test, expect, type DesktopFixture } from './fixtures/desktop'
import type { FixtureHub } from './fake-server'

function holdSessionRead(server: FixtureHub) {
  let release: () => void = () => {
    throw new Error('Read gate not initialized')
  }
  server.sessionReadGates.set(
    'design',
    new Promise<void>((resolve) => {
      release = resolve
    }),
  )
  return () => {
    server.sessionReadGates.delete('design')
    release()
  }
}

async function emitObservedUpdate({ page, server }: DesktopFixture, data: SessionPatch) {
  // Observe the real preload delivery before releasing the competing REST
  // snapshot. The assertions below still use the rendered session controls.
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-session-update-observed')
    const unsubscribe = window.desktop.onEvent((event) => {
      if (
        event.type === 'sync' &&
        event.event.type === 'session-updated' &&
        event.event.sessionId === 'design'
      ) {
        document.documentElement.setAttribute('data-session-update-observed', 'true')
        unsubscribe()
      }
    })
  })
  server.emit({ type: 'session-updated', sessionId: 'design', data })
  await expect(page.locator('html')).toHaveAttribute('data-session-update-observed', 'true')
}

test('a first session read retains a newer translation setting received over SSE', async ({ desktop }) => {
  const { page, server, errors } = desktop
  server.inputTranslation.supported = true
  const release = holdSessionRead(server)
  try {
    await page.getByTestId('session-design').click()
    await expect.poll(() => server.sessionReadRequests.filter((id) => id === 'design').length).toBe(1)
    const session = server.sessions.get('design')
    if (!session?.metadata) throw new Error('Missing design fixture')
    session.metadata = { ...session.metadata, name: '实时更新的标题', translateInput: true }
    session.metadataVersion++
    await emitObservedUpdate(desktop, {
      metadata: { version: session.metadataVersion, value: session.metadata },
    })
  } finally {
    release()
  }
  const chat = page.getByTestId('chat-design')
  await expect(chat.getByRole('checkbox', { name: '将输入翻译成英语' })).toBeChecked()
  await expect(chat.getByText('Hub 默认设置', { exact: true })).toHaveCount(0)
  expect(server.sessionReadRequests.filter((id) => id === 'design')).toHaveLength(1)
  expect(errors).toEqual([])
})

test('an equal-clock heartbeat cannot make a newly queued session look idle', async ({ desktop }) => {
  const { page, server, errors } = desktop
  const session = server.sessions.get('design')
  if (!session) throw new Error('Missing design fixture')
  // A queued turn advances thinking without moving the last presence clock.
  session.thinking = true
  session.thinkingAt = session.activeAt + 1
  session.activeTurnStartedAt = session.thinkingAt
  const release = holdSessionRead(server)
  try {
    await page.getByTestId('session-design').click()
    await expect.poll(() => server.sessionReadRequests.filter((id) => id === 'design').length).toBe(1)
    await emitObservedUpdate(desktop, {
      active: true,
      activeAt: session.activeAt,
      thinking: false,
      activeTurnStartedAt: null,
    })
  } finally {
    release()
  }
  const chat = page.getByTestId('chat-design')
  await expect(chat.locator('.composer-status')).toHaveText('处理中…')
  await expect(chat.locator('.thinking-indicator')).toBeVisible()
  expect(server.sessionReadRequests.filter((id) => id === 'design')).toHaveLength(2)
  expect(errors).toEqual([])
})
