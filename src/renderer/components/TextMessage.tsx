import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Session } from '@hapi/protocol'
import type { AgentTextBlock, UserTextBlock } from '@/chat/types'
import { MessageAttachments } from '@/components/AssistantChat/messages/MessageAttachments'
import { useTranslation as useHapiTranslation } from '@/lib/use-translation'
import { inputTranslation } from '../lib/inputTranslation'
import { MarkdownRenderer } from './Markdown'
import { MessageActions } from './MessageActions'
import './input-translation.css'

export function TextMessage({
  block,
  metadata,
}: {
  block: UserTextBlock | AgentTextBlock
  metadata: Session['metadata']
}) {
  const { t } = useTranslation()
  const { t: web } = useHapiTranslation()
  const source = useRef<HTMLElement>(null)
  const [showSent, setShowSent] = useState(false)
  const user = block.kind === 'user-text'
  const translation = inputTranslation(user ? block.meta : undefined)
  const text = showSent ? block.text : (translation.original ?? block.text)
  return (
    <article
      ref={source}
      className={`message ${user ? 'user-message' : 'agent-message'}`}
      aria-label={t(user ? 'You' : 'Agent')}
    >
      <div className={user ? 'user-bubble' : 'agent-prose'}>
        <MarkdownRenderer content={text} userMessage={user} />
        {user && block.attachments && <MessageAttachments attachments={block.attachments} />}
        {translation.original !== null ? (
          <div className="message-translation-status" data-hapi-share-export-exclude="true">
            <span>{t('Translated to English')} · </span>
            <button
              type="button"
              className="message-translation-toggle"
              aria-pressed={showSent}
              onClick={() => setShowSent((value) => !value)}
            >
              {t(showSent ? 'Show original text' : 'Show sent translation')}
            </button>
          </div>
        ) : translation.failed ? (
          <div className="message-translation-status" data-hapi-share-export-exclude="true">
            {t('Translation failed; original text sent.')}
          </div>
        ) : null}
      </div>
      <div className="message-role" data-hapi-share-export-exclude="true">
        {user && block.steered && (
          <span title={web('queuedMessages.steeredBadgeTitle')}>{web('queuedMessages.steeredBadge')}</span>
        )}
        <time
          dateTime={new Date(block.createdAt).toISOString()}
          title={new Date(block.createdAt).toLocaleString()}
        >
          {new Date(block.createdAt).toLocaleString(undefined, {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          })}
        </time>
        <MessageActions
          text={text}
          source={source}
          title={metadata?.name || metadata?.summary?.text || metadata?.promptTitle || t('Session')}
          role={user ? 'user' : 'assistant'}
        />
      </div>
    </article>
  )
}
