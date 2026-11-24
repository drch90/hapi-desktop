import type { Session, SyncEvent } from '@hapi/protocol/schemas'

/** Configurable Hub responses; this fixture does not run a translation provider. */
export class InputTranslationFixture {
  supported = false
  available = true
  defaultEnabled = false
  failSave = false
  failTranslation = false
  saveGate: Promise<void> | null = null
  translations = new Map<string, string>()

  async handle(options: {
    path: string
    method: string
    body: Record<string, unknown>
    sessions: Map<string, Session>
    emit: (event: SyncEvent) => void
    reply: (value: unknown, status?: number) => void
  }): Promise<boolean> {
    const { path, method, body, sessions, emit, reply } = options
    if (method === 'GET' && (path === '/api/features' || path === '/api/hub-settings')) {
      if (!this.supported) reply({}, 404)
      else
        reply(
          path === '/api/features'
            ? { inputTranslation: { available: this.available } }
            : { translateInputByDefault: this.defaultEnabled },
        )
      return true
    }
    const id = /^\/api\/sessions\/([^/]+)$/.exec(path)?.[1]
    if (method !== 'PATCH' || !id || typeof body.translateInput !== 'boolean') return false
    await this.saveGate
    const session = sessions.get(id)
    if (!this.supported || !session?.metadata) reply({}, 404)
    else if (this.failSave) reply({}, 409)
    else {
      session.metadata = { ...session.metadata, translateInput: body.translateInput }
      session.metadataVersion++
      emit({
        type: 'session-updated',
        sessionId: id,
        data: {
          metadata: { version: session.metadataVersion, value: session.metadata },
        },
      })
      reply({ ok: true })
    }
    return true
  }

  message(session: Session, text: string) {
    const enabled =
      this.supported && this.available && (session.metadata?.translateInput ?? this.defaultEnabled)
    if (enabled && this.failTranslation) return { text, meta: { translationFailed: true } }
    const translated = enabled ? this.translations.get(text) : undefined
    return translated === undefined
      ? { text, meta: {} }
      : { text: translated, meta: { translatedFrom: text } }
  }
}
