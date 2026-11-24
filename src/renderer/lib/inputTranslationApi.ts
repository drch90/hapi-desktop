import { z } from 'zod'
import { ApiError } from '@/api/client'

// Project only the fields this desktop feature consumes; PR awareness and
// global settings mutations remain separate capabilities.
const featuresSchema = z.object({
  inputTranslation: z.object({ available: z.boolean() }).optional(),
})
const defaultsSchema = z.object({ translateInputByDefault: z.boolean().optional() })
const savedSchema = z.object({ ok: z.literal(true) })

export type InputTranslationConfig = {
  supported: boolean
  available: boolean
  defaultEnabled: boolean
}

export function inputTranslationApi(transport: <T>(path: string, init?: RequestInit) => Promise<T>) {
  return {
    async getInputTranslationConfig(): Promise<InputTranslationConfig> {
      let features: z.infer<typeof featuresSchema>
      try {
        features = featuresSchema.parse(await transport<unknown>('/api/features'))
      } catch (error) {
        if (!(error instanceof ApiError) || ![404, 405, 501].includes(error.status)) throw error
        return { supported: false, available: false, defaultEnabled: false }
      }
      if (!features.inputTranslation) return { supported: false, available: false, defaultEnabled: false }
      const defaults = defaultsSchema.parse(await transport<unknown>('/api/hub-settings'))
      return {
        supported: true,
        available: features.inputTranslation.available,
        // The first per-session implementation predates the global default.
        defaultEnabled: defaults.translateInputByDefault ?? false,
      }
    },
    async setSessionTranslateInput(sessionId: string, enabled: boolean): Promise<void> {
      savedSchema.parse(
        await transport<unknown>(`/api/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ translateInput: enabled }),
        }),
      )
    },
  }
}
