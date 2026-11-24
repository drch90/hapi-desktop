import { isObject } from '@hapi/protocol'

export function inputTranslation(meta: unknown): { original: string | null; failed: boolean } {
  if (!isObject(meta) || meta.sentFrom === 'hapi-system') return { original: null, failed: false }
  return {
    original: typeof meta.translatedFrom === 'string' ? meta.translatedFrom : null,
    failed: meta.translationFailed === true,
  }
}

export function originalUserText(text: string, meta: unknown): string {
  return inputTranslation(meta).original ?? text
}
