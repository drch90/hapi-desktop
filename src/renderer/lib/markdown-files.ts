import { createContext } from 'react'
import type { Element } from 'hast'
import { defaultUrlTransform } from 'react-markdown'
import { getMarkdownImageMimeType, resolveMarkdownFileImage } from '@/lib/markdown-file-assets'
import { resolveLexicalPath, splitHrefMeta } from '@/lib/markdown-href-policy'

declare module 'hast' {
  interface ElementData {
    sessionImagePath?: string
  }
}

export type MarkdownFiles = {
  scope: string
  sessionId: string
  workspacePath?: string
  currentFile?: string
}

export const LinkContext = createContext<{
  openSession: (id: string) => void
  openFile: (path: string) => void
  files?: MarkdownFiles
}>({ openSession: () => {}, openFile: () => {} })

// Keep native paths as parser metadata. A file URL must never become a DOM
// href/src in Electron, even when the session lives on the same machine.
export function markdownUrlTransform(url: string, key: string, node: Element): string {
  if ((node.tagName === 'a' && key === 'href') || (node.tagName === 'img' && key === 'src')) {
    const fileUrl = /^file:\/\/\/(?!\/)/i.test(url)
    if (fileUrl || /^[a-z]:(?:[\\/]|%5c)/i.test(url)) {
      const path = fileUrl ? url.slice('file://'.length).replace(/^\/(?=[a-z]:\/)/i, '') : url
      node.data = { ...node.data, sessionImagePath: path }
      return ''
    }
  }
  return defaultUrlTransform(url)
}

export function resolveSessionImage(src: string | undefined, files?: MarkdownFiles) {
  if (!files || !src) return null
  // UNC and encoded authorities are never runner workspace references.
  try {
    const decoded = decodeURIComponent(splitHrefMeta(src).path)
    if (/^[\\/]{2}|[\x00-\x1f\x7f]/.test(decoded)) return null
    if (/^[a-z][a-z\d.+-]*:/i.test(decoded) && !/^[a-z]:[\\/]/i.test(decoded)) return null
    if (/^[\\/]/.test(decoded) && !files.workspacePath) return null
  } catch {
    return null
  }
  // File links can open a document using a path such as notes/../report.md.
  const currentFile = resolveLexicalPath(files.currentFile ?? '')
  if (currentFile === null) return null
  const target = resolveMarkdownFileImage(currentFile, src, {
    workspacePath: files.workspacePath,
  })
  if (target.kind !== 'local') return null
  const mime = getMarkdownImageMimeType(target.path)
  return typeof mime === 'string' ? { path: target.path, mime } : null
}
