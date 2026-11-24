import { useMemo, type ReactNode } from 'react'
import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'
import type { UserTextBlock } from '@/chat/types'
import { hubRequestSchema } from '../src/shared/policy'
import { createApi } from '../src/renderer/lib/api'
import { useInputTranslation } from '../src/renderer/lib/useInputTranslation'
import { readSessionDetail } from '../src/renderer/lib/sessionRead'
import { sessionKey } from '../src/renderer/lib/sync'
import { TextMessage } from '../src/renderer/components/TextMessage'
import { InputTranslationControl } from '../src/renderer/components/InputTranslationControl'
import { beginQueueEdit, loadQueueEdit } from '../src/renderer/lib/queueEdit'
import { fixtureMessage, fixtureSession } from './fake-server'

const { copy } = vi.hoisted(() => ({ copy: vi.fn(async () => true) }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@/lib/use-translation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@/hooks/useCopyToClipboard', () => ({ useCopyToClipboard: () => ({ copy, copied: false }) }))

type Request = { path: string; method: string; body?: unknown; scope?: string }
const clients: QueryClient[] = []
function harness() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  clients.push(client)
  const session = fixtureSession('translation', 'Original title', 'codex')
  const state = { available: true, defaultEnabled: true, error: false }
  const responses = new Map<string, unknown>()
  const request = vi.fn(async (input: Request) => {
    if (responses.has(input.path)) return { ok: true, value: await responses.get(input.path) }
    if (input.path === '/api/features')
      return { ok: true, value: { inputTranslation: { available: state.available } } }
    if (input.path === '/api/hub-settings')
      return { ok: true, value: { translateInputByDefault: state.defaultEnabled } }
    if (input.method === 'PATCH') {
      if (state.error) throw new ApiError('Rejected', 409)
      const parsed = hubRequestSchema.parse(input)
      const value = parsed.body
      if (
        session.metadata &&
        typeof value === 'object' &&
        value &&
        'translateInput' in value &&
        typeof value.translateInput === 'boolean'
      ) {
        session.metadata = { ...session.metadata, translateInput: value.translateInput }
        session.metadataVersion++
      }
      return { ok: true, value: { ok: true } }
    }
    return { ok: true, value: { session: structuredClone(session) } }
  })
  Object.defineProperty(window, 'desktop', { configurable: true, value: { request } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  function useSubject(scope: string) {
    const api = useMemo(() => createApi(scope), [scope])
    const read = useQuery({
      queryKey: sessionKey(session.id),
      queryFn: ({ signal }) => readSessionDetail(client, api, session.id, signal),
    })
    return useInputTranslation(api, scope, read.data, true)
  }
  return { client, request, responses, session, state, wrapper, useSubject }
}

afterEach(() => {
  cleanup()
  clients.splice(0).forEach((client) => client.clear())
  Reflect.deleteProperty(window, 'desktop')
  copy.mockClear()
  localStorage.clear()
})

describe('input translation compatibility and controls', () => {
  it('allows only the config reads and a narrow session translation write', () => {
    for (const path of ['/api/features', '/api/hub-settings']) {
      expect(hubRequestSchema.safeParse({ method: 'GET', path }).success).toBe(true)
      for (const method of ['PUT', 'PATCH', 'POST', 'DELETE'])
        expect(hubRequestSchema.safeParse({ method, path }).success).toBe(false)
    }
    expect(
      hubRequestSchema.safeParse({ method: 'PATCH', path: '/api/sessions/s', body: { translateInput: true } })
        .success,
    ).toBe(true)
    for (const body of [{ translateInput: 'yes' }, { translateInput: true, name: 'unrelated' }])
      expect(hubRequestSchema.safeParse({ method: 'PATCH', path: '/api/sessions/s', body }).success).toBe(
        false,
      )
  })

  it('hides controls on old Hubs and rejects malformed capability data', async () => {
    const { request, responses } = harness()
    const api = createApi('hub:account')
    request.mockRejectedValueOnce(new ApiError('Missing', 404))
    await expect(api.getInputTranslationConfig()).resolves.toMatchObject({ supported: false })
    responses.set('/api/features', {})
    await expect(api.getInputTranslationConfig()).resolves.toMatchObject({ supported: false })
    responses.set('/api/features', { inputTranslation: { available: 'yes' } })
    await expect(api.getInputTranslationConfig()).rejects.toThrow()
    responses.delete('/api/features')
    responses.set('/api/hub-settings', { translateInputByDefault: 'true' })
    await expect(api.getInputTranslationConfig()).rejects.toThrow()
  })

  it('uses the global default until an explicit session value is confirmed', async () => {
    const h = harness()
    const view = renderHook(() => h.useSubject('hub:alice'), { wrapper: h.wrapper })
    await waitFor(() => expect(view.result.current.enabled).toBe(true))
    expect(view.result.current.fromDefault).toBe(true)
    await act(async () => view.result.current.toggle())
    await waitFor(() => expect(view.result.current.enabled).toBe(false))
    expect(view.result.current.fromDefault).toBe(false)
    expect(h.request).toHaveBeenCalledWith({
      path: '/api/sessions/translation',
      method: 'PATCH',
      scope: 'hub:alice',
      body: { translateInput: false },
    })
    expect(h.session.metadata?.name).toBe('Original title')
  })

  it('shows an unknown setting as an error and lets the user refresh it', async () => {
    const h = harness()
    h.responses.set('/api/hub-settings', { translateInputByDefault: 'invalid' })
    const view = render(<InputTranslationControl scope="hub:alice" session={h.session} connected />, {
      wrapper: h.wrapper,
    })
    await view.findByRole('alert')
    expect(view.getByRole('alert').textContent).toContain('The request failed. Refresh and try again.')
    expect(view.queryByRole('checkbox')).toBeNull()
    h.responses.delete('/api/hub-settings')
    fireEvent.click(view.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(view.getByRole('checkbox')).toHaveProperty('checked', true))
    expect(view.queryByRole('alert')).toBeNull()
  })

  it('retains the confirmed value on rejection and permits retry', async () => {
    const h = harness()
    const view = renderHook(() => h.useSubject('hub:alice'), { wrapper: h.wrapper })
    await waitFor(() => expect(view.result.current.enabled).toBe(true))
    h.state.error = true
    await act(async () => view.result.current.toggle())
    expect(view.result.current.enabled).toBe(true)
    expect(view.result.current.failed).toBe(true)
    h.state.error = false
    await act(async () => view.result.current.toggle())
    await waitFor(() => expect(view.result.current.enabled).toBe(false))
    expect(view.result.current.failed).toBe(false)
  })

  it('locks repeated saves and ignores a late failure after changing accounts', async () => {
    const h = harness()
    let rejectSave: (error: Error) => void = () => {
      throw new Error('Save not started')
    }
    const blocked = new Promise<never>((_resolve, reject) => {
      rejectSave = reject
    })
    const view = renderHook(({ scope }) => h.useSubject(scope), {
      wrapper: h.wrapper,
      initialProps: { scope: 'hub:alice' },
    })
    await waitFor(() => expect(view.result.current.enabled).toBe(true))
    h.responses.set('/api/sessions/translation', blocked)
    let first: Promise<unknown> = Promise.resolve()
    act(() => {
      first = view.result.current.toggle()
      void view.result.current.toggle()
    })
    expect(view.result.current.pending).toBe(true)
    expect(h.request.mock.calls.filter(([r]) => r.method === 'PATCH')).toHaveLength(1)
    h.responses.delete('/api/sessions/translation')
    view.rerender({ scope: 'hub:bob' })
    await waitFor(() =>
      expect(h.request.mock.calls.some(([r]) => r.scope === 'hub:bob' && r.path === '/api/features')).toBe(
        true,
      ),
    )
    await act(async () => {
      rejectSave(new Error('Old failure'))
      await first
    })
    expect(view.result.current.pending).toBe(false)
    expect(view.result.current.failed).toBe(false)
    expect(
      h.request.mock.calls.filter(([r]) => r.scope === 'hub:bob' && r.path === '/api/sessions/translation'),
    ).toHaveLength(0)
  })

  it('can turn off an explicit setting when the translation provider is unavailable', async () => {
    const h = harness()
    h.state.available = false
    h.session.metadata = { ...h.session.metadata, path: '/fixture', host: 'fixture', translateInput: true }
    const view = renderHook(() => h.useSubject('hub:alice'), { wrapper: h.wrapper })
    await waitFor(() => expect(view.result.current.enabled).toBe(true))
    await act(async () => view.result.current.toggle())
    await waitFor(() => expect(view.result.current.enabled).toBe(false))
    expect(view.result.current.canChange).toBe(false)
  })
})

describe('translated user text', () => {
  const original = '  # 保留原文\n\t**符号**与缩进\n\n'
  const sent = '  # Keep the original\n\t**symbols** and indentation\n\n'
  const block: UserTextBlock = {
    kind: 'user-text',
    id: 'translated',
    localId: 'local-translation',
    createdAt: 1,
    text: sent,
    meta: { sentFrom: 'webapp', translatedFrom: original },
  }

  it('renders original text and copies the selected original or sent translation losslessly', async () => {
    const view = render(<TextMessage block={block} metadata={null} />)
    expect(view.container.querySelector('.user-text-literal')?.textContent).toBe(original)
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Copy' }))
    })
    expect(copy).toHaveBeenLastCalledWith(original)
    fireEvent.click(view.getByRole('button', { name: 'Show sent translation' }))
    expect(view.container.querySelector('.user-text-literal')?.textContent).toBe(sent)
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Copy' }))
    })
    expect(copy).toHaveBeenLastCalledWith(sent)
    fireEvent.click(view.getByRole('button', { name: 'Show original text' }))
    expect(view.container.querySelector('.user-text-literal')?.textContent).toBe(original)
  })

  it('shows a failed translation and keeps the unchanged text', () => {
    const view = render(
      <TextMessage block={{ ...block, text: original, meta: { translationFailed: true } }} metadata={null} />,
    )
    expect(view.getByText('Translation failed; original text sent.')).toBeTruthy()
    expect(view.queryByRole('button', { name: 'Show sent translation' })).toBeNull()
    expect(view.container.querySelector('.user-text-literal')?.textContent).toBe(original)
  })

  it('restores original input when editing a translated queued message', () => {
    const message = {
      ...fixtureMessage('queued-translation', 1, sent, true),
      localId: 'local-translation',
      invokedAt: null,
      content: { role: 'user', content: { type: 'text', text: sent }, meta: block.meta },
    }
    beginQueueEdit('hub:alice', 'translation', message, 'New draft')
    expect(loadQueueEdit('hub:alice', 'translation')).toMatchObject({
      text: original,
      draftText: 'New draft',
      localId: 'local-translation',
      state: 'checking',
    })
  })
})
