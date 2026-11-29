import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileReadResponse } from '@/types/api'
import type { DesktopBridge } from '../src/shared/bridge'
import { LinkContext, MarkdownRenderer, MarkdownTree } from '../src/renderer/components/Markdown'
import { renderMarkdownSections } from '../src/renderer/lib/markdown-preview'
import type { MarkdownFiles } from '../src/renderer/lib/markdown-files'
import { createShareSnapshot } from '../src/renderer/lib/share-image'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const request = vi.fn<DesktopBridge['request']>()
const openExternal = vi.fn()
const openFile = vi.fn()
const files: MarkdownFiles = { scope: 'hub:account', sessionId: 'design', workspacePath: '/root' }
const sample = { success: true, content: 'YWJj', size: 3 }
const ok = (value: FileReadResponse) => ({ ok: true as const, value })

beforeEach(() => {
  request.mockReset().mockResolvedValue(ok(sample))
  vi.stubGlobal('desktop', { request, openExternal })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function show(content: string, location = files, options: { worker?: boolean; user?: boolean } = {}) {
  const client = new QueryClient()
  function body(current: MarkdownFiles) {
    return (
      <QueryClientProvider client={client}>
        <LinkContext.Provider value={{ files: current, openFile, openSession: vi.fn() }}>
          {options.worker ? (
            <div className="markdown">
              {renderMarkdownSections(content, { userMessage: options.user }).map(({ tree }, index) => (
                <MarkdownTree key={index} tree={tree} />
              ))}
            </div>
          ) : (
            <MarkdownRenderer content={content} userMessage={options.user} />
          )}
        </LinkContext.Provider>
      </QueryClientProvider>
    )
  }
  const view = render(body(location))
  return { ...view, switchTo: (next: MarkdownFiles) => view.rerender(body(next)) }
}

describe('workspace images in Markdown', () => {
  it.each([false, true])(
    'renders absolute images and opens the original through its session (worker=%s)',
    async (worker) => {
      const path = '/root/.gemini/antigravity-cli/brain/art/清风 廉洁.jpg'
      const original = '/root/原图 #1.jpg'
      const { container } = show(`![清风](<${path}>)\n\n[原图](file:///root/原图%20%231.jpg)`, files, {
        worker,
      })
      const image = await screen.findByRole('img', { name: '清风' })
      expect(image.getAttribute('src')).toBe('data:image/jpeg;base64,YWJj')
      const urls = request.mock.calls.map(([input]) => new URL(input.path, 'https://fixture'))
      expect(
        urls.map((url) => [url.pathname, url.searchParams.get('path'), url.searchParams.get('maxBytes')]),
      ).toEqual([['/api/sessions/design/file', path, '10485760']])
      expect(request.mock.calls[0][0].scope).toBe(files.scope)
      fireEvent.click(screen.getByText('原图'))
      expect(openFile).toHaveBeenCalledWith(original)
      expect(openExternal).not.toHaveBeenCalled()
      expect(container.querySelector('[src^="file:"], [href^="file:"]')).toBeNull()
      fireEvent.load(image)
      const snapshot = document.createElement('div')
      snapshot.innerHTML = createShareSnapshot(container)
      expect(snapshot.querySelector('img')?.src).toBe(image.getAttribute('src'))
      expect(snapshot.querySelector('button')).toBeNull()
    },
  )

  it('resolves images beside a Markdown file and keeps the preview outside a mixed formatted link', async () => {
    show('[**![Ink](../art/ink.png) 阅读手册**](manual.md)', {
      ...files,
      currentFile: 'notes/text/drawing.md',
    })
    const image = await screen.findByRole('img', { name: 'Ink' })
    expect(image.closest('button')).toBeTruthy()
    expect(image.closest('a')).toBeNull()
    const path = new URL(request.mock.calls[0][0].path, 'https://fixture').searchParams.get('path')
    expect(path).toBe('notes/art/ink.png')
    fireEvent.click(screen.getByRole('link', { name: '阅读手册' }))
    expect(openFile).toHaveBeenCalledWith('manual.md')
  })

  it('recognizes drive paths and local file URLs for a Windows runner', async () => {
    show('![Sketch](C:%5CWork%5C画.jpg)\n\n[原图](file:///c:/work/画.jpg)', {
      ...files,
      workspacePath: 'C:\\Work',
    })
    await screen.findByRole('img', { name: 'Sketch' })
    expect(new URL(request.mock.calls[0][0].path, 'https://fixture').searchParams.get('path')).toBe(
      'C:/Work/画.jpg',
    )
    fireEvent.click(screen.getByRole('link', { name: '原图' }))
    expect(openFile).toHaveBeenCalledWith('c:/work/画.jpg')
  })

  it('resolves the containing document before applying a relative image path', async () => {
    show('![Inside](./inner.png)\n\n![Outside](../outer.png)', {
      ...files,
      currentFile: 'notes/../guide.md',
    })
    await screen.findByRole('img', { name: 'Inside' })
    expect(screen.queryByRole('img', { name: 'Outside' })).toBeNull()
    expect(
      request.mock.calls.map(([input]) => new URL(input.path, 'https://fixture').searchParams.get('path')),
    ).toEqual(['inner.png'])
  })

  it('keeps external, out-of-workspace and non-image references inert', () => {
    const paths = [
      'https://example.com/p.png',
      '//server/p.png',
      'file://server/p.png',
      'file:///other/p.png',
      '/root-other/p.png',
      '/root/sub/%2e%2e/../other/p.png',
      '../p.png',
      '%5C%5Cserver/p.png',
      'data:image/png;base64,YQ==',
      'docs/data.txt',
    ]
    const { container } = show(
      paths.map((src, i) => `![Picture ${i}](${src})`).join('\n\n') +
        '\n\n[Outside](file:///other/secret.jpg)',
    )
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('[Picture 0]')
    fireEvent.click(screen.getByText('Outside'))
    expect(openFile).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
    expect(openExternal).not.toHaveBeenCalled()
  })

  it('keeps image syntax literal in a user message', () => {
    const content = '  ![清廉](/root/清廉.jpg)\n\n![Ink](file:///root/ink.png)'
    const { container } = show(content, files, { user: true })
    expect(container.textContent).toBe(content)
    expect(request).not.toHaveBeenCalled()
  })

  it('ignores late reads when the account switches with the same session and path', async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<DesktopBridge['request']>>>()
    request
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValueOnce(ok({ success: true, content: 'bmV3' }))
    const view = show('![Picture](art.png)')
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    view.switchTo({ ...files, scope: 'another-hub:account' })
    const image = await screen.findByRole('img', { name: 'Picture' })
    await act(async () => pending.resolve(ok(sample)))
    expect(image.getAttribute('src')).toBe('data:image/png;base64,bmV3')
    expect(request.mock.calls.map(([input]) => input.scope)).toEqual([files.scope, 'another-hub:account'])
  })

  it('enforces the preview byte limit with missing or inaccurate size metadata', async () => {
    request
      .mockResolvedValueOnce(ok({ ...sample, size: 10 * 1024 * 1024 + 1 }))
      .mockResolvedValueOnce(ok({ success: true, content: 'AAAA'.repeat(Math.ceil((10 * 1024 * 1024) / 3)) }))
    const { container } = show('![Oversize](a.png)\n\n![Legacy](b.jpg)')
    await screen.findByText(/\[Oversize\] File is too large/)
    await screen.findByText(/\[Legacy\] File is too large/)
    expect(container.querySelector('img')).toBeNull()
  })

  it('can retry a missing file and an undecodable thumbnail', async () => {
    request.mockResolvedValueOnce(ok({ success: false, error: 'File missing' }))
    show('![Drawing](drawing.jpg)')
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    const image = await screen.findByRole('img', { name: 'Drawing' })
    fireEvent.error(image)
    expect(screen.queryByRole('img')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    fireEvent.load(await screen.findByRole('img', { name: 'Drawing' }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Drawing/ }).disabled).toBe(false)
  })
})
