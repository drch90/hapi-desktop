import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { Session } from '@hapi/protocol'
import { createApi, operationErrorKey } from '../lib/api'
import { useInputTranslation } from '../lib/useInputTranslation'
import './input-translation.css'

export function InputTranslationControl({
  scope,
  session,
  connected,
}: {
  scope: string
  session?: Session
  connected: boolean
}) {
  const { t } = useTranslation()
  const api = useMemo(() => createApi(scope), [scope])
  const state = useInputTranslation(api, scope, session, connected)
  if (!state.visible) return null
  return (
    <div className="composer-context input-translation-control">
      <label>
        {state.enabled !== null && (
          <input
            type="checkbox"
            checked={state.enabled === true}
            disabled={!state.canChange}
            onChange={() => void state.toggle()}
          />
        )}
        <span>{t('Translate input to English')}</span>
      </label>
      {state.fromDefault && <small>{t('Hub default')}</small>}
      {state.pending && <span role="status">{t('Saving…')}</span>}
      {state.failed && (
        <div className="input-translation-error" role="alert">
          <div className="input-translation-error-message" tabIndex={0}>
            {t('Input translation could not be confirmed.')} {t(operationErrorKey(state.error))}
          </div>
          <button type="button" disabled={!connected || state.pending} onClick={() => void state.refresh()}>
            {t('Refresh')}
          </button>
        </div>
      )}
    </div>
  )
}
