import { Fragment, memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUp,
  X,
  Square,
  RotateCcw,
  Pencil,
  Archive,
  ChevronDown,
  ChevronRight,
  Bot,
  SlidersHorizontal,
  Trash2,
  ListTree,
  ArrowDownToLine,
  Paperclip,
  NotebookPen,
  Calendar,
  Clock,
  Shield,
  Brain,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import type { Session } from '@hapi/protocol/schemas'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ApiError } from '@/api/client'
import { finalizeMigratedScratchlistParkCleanup } from '@/lib/scratchlistAttachmentFlow'
import { RenameSessionDialog } from '@/components/RenameSessionDialog'
import { ToolCard } from '@/components/ToolCard/ToolCard'
import { ToolGroupCard } from '@/components/ToolCard/ToolGroupCard'
import { useTranslation as useHapiTranslation } from '@/lib/use-translation'
import { HappyChatProvider } from '@/components/AssistantChat/context'
import { buildVisibleChatBlocks, isToolGroupBlock, type ToolGroupBlock } from '@/chat/toolGroups'
import { RequestUserInputFooter } from '@/components/ToolCard/RequestUserInputFooter'
import { AskUserQuestionFooter } from '@/components/ToolCard/AskUserQuestionFooter'
import { isRequestUserInputToolName } from '@/components/ToolCard/requestUserInput'
import { isAskUserQuestionToolName } from '@/components/ToolCard/askUserQuestion'
import { CodeBlock } from '@/components/CodeBlock'
import { useMessages } from '@/hooks/queries/useMessages'
import { appendOptimisticMessage, removeOptimisticMessage } from '@/lib/message-window-store'
import { useSlashCommands } from '@/hooks/queries/useSlashCommands'
import { Autocomplete } from '@/components/ChatInput/Autocomplete'
import { applySuggestion } from '@/utils/applySuggestion'
import { findActiveWord } from '@/utils/findActiveWord'
import type { SessionSummary, Machine } from '@/types/api'
import {
  isObject,
  isSteeringSupportedForSession,
  getPermissionModeLabel,
  getPermissionModesForFlavor,
  getCodexCollaborationModeLabel,
  getCopilotAgentModeLabel,
  supportsEffort,
  toSessionSummary,
  type MessageDeliveryMode,
} from '@hapi/protocol'
import { formatSessionHeaderTimestamp } from '@/lib/sessionHeaderTimestamp'
import { getReasoningEffortForFlavor } from '@/lib/codexStatusLabels'
import { reduceChatBlocks } from '@/chat/reducer'
import { getEventPresentation, formatDuration } from '@/chat/presentation'
import type { ChatBlock, ToolCallBlock } from '@/chat/types'
import { useQueueEdit, saveQueueEdit, queueEditEpoch } from '../lib/queueEdit'
import { api, createApi, errorKey, operationErrorKey, unwrap } from '../lib/api'
import { useAttachments } from '../lib/useAttachments'
import { AttachmentTray } from './AttachmentTray'
import { queries, refreshSessions, sessionKey, watchSession } from '../lib/sync'
import { readSessionDetail } from '../lib/sessionRead'
import { hasForegroundWork } from '../lib/sessionActivity'
import {
  loadDraft,
  saveDraft,
  sessionLocalStateEvent,
  type Draft,
  type SessionLocalStateChange,
} from '../lib/workspace'
import {
  cancelAttempt,
  checkDelivery,
  loadAttempt,
  useAttempt,
  storeAttempt,
  uncertainDelivery,
  type SendAttempt,
} from '../lib/outbox'
import { MarkdownRenderer, LinkContext } from './Markdown'
import { TextMessage } from './TextMessage'
import { InputTranslationControl } from './InputTranslationControl'
import { originalUserText } from '../lib/inputTranslation'
import { SystemMessage } from './SystemMessage'
import { ModelErrorEvent } from './ModelErrorEvent'
import { ToolMessage } from './ToolMessage'
import { Scratchlist } from './Scratchlist'
import { ContextUsage } from './Usage'
import { ComposerStatus } from './ComposerStatus'
import { QueuedMessages } from './QueuedMessages'
import { SendRecoveryNotice } from './SendRecoveryNotice'
import { CompactSummary } from './CompactSummary'
import { SessionConfiguration } from './SessionConfiguration'
import { GeneratedMediaCard } from './GeneratedMediaCard'
import { ConversationOutlinePanel } from '@/components/AssistantChat/HappyThread'
import { buildConversationOutline } from '@/chat/outline'
import { useTranscriptNavigation } from '../lib/useTranscriptNavigation'
import { useComposerSuggestions } from '../lib/useComposerSuggestions'
import { isComposerCommand, isNativeClearCommand } from '../lib/composerCommands'
import { parkComposerDraft, useComposerPark } from '../lib/composerPark'
import { formatFileReference } from '@/lib/file-composer'
import {
  resolvePendingSchedule,
  validateSpecificDatetime,
  type PendingSchedule,
} from '@/components/AssistantChat/ScheduleTimePicker'
import { ScheduleSendButton } from './ScheduleSendButton'
import type { Settings } from '../../shared/bridge'
import { toIntlLocale } from '../../shared/i18n'
import { createChatBlockSelector, reuseChatBlocks } from '../lib/chat-rendering'
import { buildArticleTranscript, chatBlockKey, type ExecutionTrace } from '../lib/article-transcript'

const MemoToolGroupCard = memo(ToolGroupCard)

function formatShortDate(timestamp: number, locale?: string): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '—'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

type ChatProps = {
  id: string
  scope: string
  connected: boolean
  sessions: SessionSummary[]
  machines: Machine[]
  attentionToken?: number
  enterBehavior: Settings['enterBehavior']
  codexExplorationCollapsed: boolean
  replaceSession: (from: string, to: string) => void
  sessionDeleted: (id: string) => void
  sessionArchived: (id: string, beforeArchive: SessionSummary) => Promise<void>
  keepSession: (id: string) => void
  openSession: (id: string) => void
  openFile: (path: string) => void
  registerComposer: (id: string, insert: ((path: string) => void) | null) => void
}

export function Chat({
  id,
  scope,
  connected,
  sessions,
  machines,
  attentionToken,
  enterBehavior,
  codexExplorationCollapsed,
  replaceSession,
  sessionDeleted,
  sessionArchived,
  keepSession,
  openSession,
  openFile,
  registerComposer,
}: ChatProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || 'en')
  const scopedApi = useMemo(() => createApi(scope), [scope])
  const query = useQuery({
    queryKey: sessionKey(id),
    queryFn: ({ signal }) => readSessionDetail(queries, scopedApi, id, signal),
    refetchOnMount: (query) =>
      query.state.data?.active === false && query.state.data.metadata?.lifecycleState !== 'archived'
        ? 'always'
        : true,
  })
  const session = query.data
  const foregroundWork = hasForegroundWork(session)
  const composerPark = useComposerPark(scope, id)
  const [scratchlistOpen, setScratchlistOpen] = useState(Boolean(composerPark.pending))
  const attachments = useAttachments(scope, id, Boolean(session?.active && connected && !scratchlistOpen))
  const fileInput = useRef<HTMLInputElement>(null)
  const messages = useMessages(api, id)
  const [draft, setDraft] = useState(() => loadDraft(scope, id))
  const pendingSchedule = draft.pendingSchedule ?? null
  const routesToScratchlist = scratchlistOpen && pendingSchedule === null
  const [composerExpanded, setComposerExpanded] = useState(false)
  const composerEnterBehavior = composerExpanded ? 'newline' : enterBehavior
  const composerId = useId()
  const [commandMenuOpen, setCommandMenuOpen] = useState(false)
  const [dismissedCommandQuery, setDismissedCommandQuery] = useState<string | null>(null)
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  const [composerFocused, setComposerFocused] = useState(false)
  const [dismissedMention, setDismissedMention] = useState<string | null>(null)
  const mention =
    composerFocused && !commandMenuOpen ? findActiveWord(draft.text, selection, ['@']) : undefined
  const mentionKey = `${draft.text}:${selection.start}:${selection.end}`
  const mentionQuery = mention && mentionKey !== dismissedMention ? mention.activeWord : null
  const slashCommands = useSlashCommands(api, id, session?.metadata?.flavor ?? 'codex')
  const commandContext = {
    agent: session?.metadata?.flavor,
    commands: slashCommands.commands,
    supportsNativeClear: session?.metadata?.capabilities?.concurrentClients === true,
  }
  const commandQuery = commandMenuOpen
    ? '/'
    : /^\/[^\s]*$/.test(draft.text) && draft.text !== dismissedCommandQuery
      ? draft.text
      : null
  const suggestionQuery = commandQuery ?? mentionQuery
  const commandsOpen = commandQuery !== null
  useEffect(() => {
    if (commandsOpen) slashCommands.refetch()
  }, [commandsOpen, id, slashCommands.refetch])
  const [suggestions, selectedCommand, previousCommand, nextCommand] = useComposerSuggestions(
    suggestionQuery,
    slashCommands.commands,
    sessions,
    machines,
    id,
  )
  const queueEdit = useQueueEdit(scope, id)
  const [editWorking, setEditWorking] = useState(false)
  const attempt = useAttempt(scope, id)
  const [actionBusy, setBusy] = useState(false)
  const busy = actionBusy || composerPark.working
  const [error, setError] = useState('')
  const [rename, setRename] = useState(false)
  const [archive, setArchive] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [configuration, setConfiguration] = useState(false)
  const [questionsExpanded, setQuestionsExpanded] = useState(true)
  const [outlineOpen, setOutlineOpen] = useState(false)
  const outlineButton = useRef<HTMLButtonElement>(null)
  const outlineContainer = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const latestDraft = useRef(draft)
  const draftRevision = useRef(0)
  const migrated = useRef(false)
  const alive = useRef(true)
  function toggleComposer() {
    setComposerExpanded((value) => !value)
    // Keep the same textarea so selection and the browser undo history survive.
    requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }))
  }
  useEffect(() => {
    registerComposer(id, (path) => {
      const previous = latestDraft.current.text.trimEnd()
      const text = previous ? `${previous}\n${formatFileReference(path)}` : formatFileReference(path)
      updateDraft({ text })
      saveDraft(scope, id, latestDraft.current)
      setQuestionsExpanded(false)
      requestAnimationFrame(() => composer.current?.focus())
    })
    return () => registerComposer(id, null)
  }, [id, scope, registerComposer])
  useEffect(() => {
    const update = (event: Event) => {
      const change = (event as CustomEvent<SessionLocalStateChange>).detail
      if (change.scope !== scope) return
      if (change.phase === 'flush' && change.to === id) saveDraft(scope, id, latestDraft.current)
      if (change.phase === 'migrated') {
        if (change.from === id) migrated.current = true
        if (change.to === id) updateDraft(loadDraft(scope, id))
      }
    }
    window.addEventListener(sessionLocalStateEvent, update)
    return () => window.removeEventListener(sessionLocalStateEvent, update)
  }, [id, scope])
  useEffect(() => {
    alive.current = true
    const flushDraft = () => {
      if (!migrated.current) saveDraft(scope, id, latestDraft.current)
    }
    // Navigation skips React cleanup and can precede the debounced draft save.
    window.addEventListener('pagehide', flushDraft)
    const unwatch = watchSession(id)
    const unsubscribe = window.desktop.onEvent((event) => {
      if (event.type === 'sync' && event.event.type === 'session-removed' && event.event.sessionId === id)
        migrated.current = true
    })
    return () => {
      window.removeEventListener('pagehide', flushDraft)
      unsubscribe()
      alive.current = false
      unwatch()
      flushDraft()
    }
  }, [id, scope])
  useEffect(() => {
    const timer = setTimeout(() => saveDraft(scope, id, latestDraft.current), 200)
    return () => clearTimeout(timer)
  }, [draft, id, scope])
  const selectBlocks = useMemo(createChatBlockSelector, [id, scope])
  const reduced = useMemo(
    () => selectBlocks(messages.messages, session?.agentState),
    [selectBlocks, messages.messages, session?.agentState],
  )
  const blocks = reduced.blocks
  const pending = useMemo(
    () =>
      reduceChatBlocks([], session?.agentState).blocks.filter(
        (block): block is ToolCallBlock => block.kind === 'tool-call' && block.tool.state === 'pending',
      ),
    [session?.agentState],
  )
  const outlineItems = useMemo(
    () =>
      buildConversationOutline(
        blocks.map((block) =>
          block.kind === 'user-text' ? { ...block, text: originalUserText(block.text, block.meta) } : block,
        ),
      ),
    [blocks],
  )
  const previousGroups = useRef<ToolGroupBlock[]>([])
  const visibleBlocks = useMemo(
    () =>
      reuseChatBlocks(
        previousGroups.current,
        buildVisibleChatBlocks(blocks, {
          hasMoreMessages: messages.hasMore,
          previousGroups: previousGroups.current,
          codexExplorationCollapsed,
        }),
      ),
    [blocks, messages.hasMore, codexExplorationCollapsed],
  )
  useEffect(() => {
    previousGroups.current = visibleBlocks.filter(isToolGroupBlock)
  }, [visibleBlocks])
  const article = useMemo(
    () => buildArticleTranscript(visibleBlocks, foregroundWork),
    [visibleBlocks, foregroundWork],
  )
  const [collapsedTraces, setCollapsedTraces] = useState<ReadonlySet<string>>(() => new Set())
  const conversationDate = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale])
  const navigation = useTranscriptNavigation({
    sessionId: id,
    initialScrollTop: draft.scrollTop,
    blocks: visibleBlocks,
    messages,
    onPosition: (scrollTop) => {
      latestDraft.current = { ...latestDraft.current, scrollTop }
    },
  })
  useEffect(() => {
    if (outlineOpen)
      outlineContainer.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
  }, [outlineOpen])
  useEffect(() => {
    if (!attentionToken || !session) return
    setQuestionsExpanded(true)
    const frame = requestAnimationFrame(() => {
      const area = document.querySelector<HTMLElement>(
        `[data-testid="chat-${CSS.escape(id)}"] .approval-area`,
      )
      if (area?.childElementCount) {
        area.focus()
        area.scrollIntoView({ block: 'nearest' })
      } else composer.current?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [attentionToken, Boolean(session), id])
  const pendingIds = new Set(pending.map((block) => block.tool.id))
  const hasQuestions = pending.some(
    (block) => isRequestUserInputToolName(block.tool.name) || isAskUserQuestionToolName(block.tool.name),
  )
  const controlledByUser =
    session?.agentState?.controlledByUser === true && !session.metadata?.capabilities?.concurrentClients
  const canSteer = Boolean(
    session?.active &&
    isSteeringSupportedForSession(session.metadata) &&
    (session.metadata?.flavor === 'pi' ? session.thinking : session.agentState?.steeringActive === true) &&
    !controlledByUser,
  )

  const updateDraft = useCallback((update: Partial<Draft>) => {
    if ('text' in update || 'pendingSchedule' in update) draftRevision.current++
    const value = {
      ...latestDraft.current,
      ...update,
      ...('text' in update || 'pendingSchedule' in update
        ? { revision: update.revision ?? crypto.randomUUID() }
        : {}),
    }
    latestDraft.current = value
    setDraft(value)
  }, [])
  function changeSchedule(schedule: PendingSchedule | null) {
    updateDraft({ pendingSchedule: schedule })
    saveDraft(scope, id, latestDraft.current)
    setError('')
    requestAnimationFrame(() => composer.current?.focus())
  }
  const toggleBlock = useCallback(
    (blockId: string) => {
      const expanded = latestDraft.current.expanded
      updateDraft({
        expanded: expanded.includes(blockId)
          ? expanded.filter((id) => id !== blockId)
          : [...expanded, blockId],
      })
    },
    [updateDraft],
  )
  function selectCommand(index: number) {
    const suggestion = suggestions[index]
    if (!suggestion) return
    const text = latestDraft.current.text
    const isMention = suggestionQuery?.startsWith('@')
    if (isMention && (!composer.current || !findActiveWord(text, selection, ['@']))) return
    const prefix = /^\/\S*/.exec(text)?.[0]
    const result = applySuggestion(
      text,
      isMention ? selection : { start: prefix?.length ?? 0, end: prefix?.length ?? 0 },
      suggestion.text,
      isMention ? ['@'] : ['/'],
    )
    updateDraft({ text: result.text })
    saveDraft(scope, id, latestDraft.current)
    setCommandMenuOpen(false)
    setSelection({ start: result.cursorPosition, end: result.cursorPosition })
    requestAnimationFrame(() => {
      composer.current?.focus()
      composer.current?.setSelectionRange(result.cursorPosition, result.cursorPosition)
    })
  }
  const refresh = useCallback(async () => {
    await Promise.all([query.refetch(), messages.refetch()])
    refreshSessions()
  }, [query.refetch, messages.refetch])
  const messageDone = useCallback(() => void refresh(), [refresh])
  const chatContext = useMemo(
    () => ({
      api,
      sessionId: id,
      metadata: session?.metadata ?? null,
      terminalToolDisplayMode: 'detailed' as const,
      showSessionSummaryInChat: false,
      disabled: !connected || busy,
      onRefresh: messageDone,
      hasMoreMessages: messages.hasMore,
      isSyncingTail: messages.isSyncingTail,
      isLoadingMoreMessages: messages.isLoadingMore,
      loadOlderMessagesPreservingScroll: navigation.loadEarlier,
    }),
    [
      id,
      session?.metadata,
      connected,
      busy,
      messageDone,
      messages.hasMore,
      messages.isSyncingTail,
      messages.isLoadingMore,
      navigation.loadEarlier,
    ],
  )
  async function action(work: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
      await refresh()
    } catch (error) {
      const key = operationErrorKey(error)
      setError(key)
      throw new Error(t(key))
    } finally {
      setBusy(false)
    }
  }
  function resumeArchivedSession() {
    void action(async () => {
      const to = await scopedApi.resumeSession(id)
      if (to !== id) await attachments.transfer(to)
      saveDraft(scope, id, latestDraft.current)
      if (to !== id) migrated.current = true
      replaceSession(id, to)
    }).catch(() => {})
  }
  async function send(retry = false, deliveryMode: MessageDeliveryMode | 'default' = 'default') {
    if (scratchlistOpen && !latestDraft.current.pendingSchedule && !retry) {
      if (deliveryMode !== 'steer') await parkDraft()
      return
    }
    if (
      busy ||
      editWorking ||
      (deliveryMode === 'steer' &&
        (!canSteer ||
          latestDraft.current.pendingSchedule ||
          isComposerCommand(latestDraft.current.text, commandContext))) ||
      !session ||
      !connected ||
      (retry
        ? !attempt?.text && !attempt?.attachments?.length
        : !latestDraft.current.text.trim() && !attachments.items.length) ||
      attachments.loading ||
      (session.active && !attachments.ready && !retry) ||
      (attempt && (!retry || attempt.status !== 'absent'))
    )
      return
    if (!latestDraft.current.revision) updateDraft({ revision: crypto.randomUUID() })
    const submitted = { ...latestDraft.current }
    const revision = draftRevision.current
    const submittedAt = Date.now()
    const scheduledAt =
      retry && attempt
        ? (attempt.scheduledAt ?? null)
        : resolvePendingSchedule(submitted.pendingSchedule ?? null, submittedAt)
    if (scheduledAt !== null && !retry) {
      if (attachments.items.length) {
        setError('Scheduled messages cannot include attachments.')
        return
      }
      const invalid = validateSpecificDatetime(scheduledAt, submittedAt)
      if (!Number.isFinite(scheduledAt) || scheduledAt <= submittedAt || invalid) {
        setError(
          invalid === 'scheduleErrorTooFar'
            ? 'Maximum schedule time is 7 days.'
            : 'Scheduled time must be in the future.',
        )
        return
      }
    }
    const selectedAttachments = attachments.select(
      retry ? (attempt?.attachments ?? []).map((item) => item.id) : undefined,
    )
    // Sending turns a historical preview into work in progress. Keep the tab
    // even if the request needs a retry or its delivery receipt is uncertain.
    keepSession(id)
    setBusy(true)
    setError('')
    let target = id
    let outgoing: SendAttempt | null = null
    try {
      if (!session.active) {
        target = await scopedApi.resumeSession(id)
        if (typeof target !== 'string' || !target || target.length > 256) throw new Error('INVALID_RESPONSE')
      }
      // Shared Codex threads use HAPI's native clear endpoint, which creates
      // and returns the new conversation. Other CLI commands stay verbatim.
      if (
        !retry &&
        scheduledAt === null &&
        session.metadata?.capabilities?.concurrentClients &&
        !selectedAttachments.length &&
        isNativeClearCommand(submitted.text)
      ) {
        const result = await scopedApi.clearConversation(target)
        if (typeof result.sessionId !== 'string' || !result.sessionId || result.sessionId.length > 256)
          throw new Error('INVALID_RESPONSE')
        target = result.sessionId
        if (draftRevision.current === revision) {
          updateDraft({ text: '', scrollTop: -1, pendingSchedule: null })
          setComposerExpanded(false)
        }
        return
      }
      const uploaded = await attachments.prepare(target, selectedAttachments)
      if (retry && target !== id && uploaded.length !== (attempt?.attachments?.length ?? 0))
        throw new Error('UPLOAD_FAILED')
      // A confirmed-absent retry keeps its identity, but never repeats an automatic
      // or explicit steer. Commands and schedules always retain queue semantics.
      const requestedMode =
        retry || isComposerCommand(submitted.text, commandContext) ? 'queue' : deliveryMode
      const resolvedMode = await scopedApi.resolveSendDeliveryMode(requestedMode, scheduledAt)
      outgoing =
        retry && attempt
          ? {
              ...attempt,
              status: 'unconfirmed',
              deliveryMode: resolvedMode,
              attachments:
                target !== id
                  ? uploaded
                  : attempt.attachments?.map(
                      (item) => uploaded.find((candidate) => candidate.id === item.id) ?? item,
                    ),
            }
          : {
              localId: crypto.randomUUID(),
              text: submitted.text,
              createdAt: submittedAt,
              status: 'unconfirmed',
              ...(uploaded.length ? { attachments: uploaded } : {}),
              deliveryMode: resolvedMode,
              draftRevision: submitted.revision,
              ...(scheduledAt !== null ? { scheduledAt } : {}),
            }
      // Persist before the network request; a crash or window reload cannot
      // turn an uncertain send into a fresh attempt with another localId.
      storeAttempt(scope, id, outgoing)
      await scopedApi.sendMessage(
        target,
        outgoing.text,
        outgoing.localId,
        outgoing.attachments,
        outgoing.scheduledAt,
        outgoing.deliveryMode ?? 'queue',
      )
      await attachments.clearSent(outgoing.attachments?.map((item) => item.id) ?? [])
      storeAttempt(scope, id, null, outgoing.localId)
      if (
        draftRevision.current === revision &&
        latestDraft.current.text === outgoing.text &&
        (!outgoing.draftRevision || latestDraft.current.revision === outgoing.draftRevision)
      ) {
        updateDraft({ text: '', scrollTop: -1, pendingSchedule: null })
        setComposerExpanded(false)
      }
      navigation.followLatest()
      if (target === id) await messages.refetch()
    } catch (error) {
      setError(errorKey(error))
      if (
        outgoing?.scheduledAt != null &&
        draftRevision.current === revision &&
        latestDraft.current.revision === outgoing.draftRevision
      ) {
        // A retry keeps the original fire time, including for a relative preset.
        // This binding is still the submitted draft; preserve its receipt revision.
        updateDraft({
          pendingSchedule: { type: 'absolute', ms: outgoing.scheduledAt },
          revision: outgoing.draftRevision,
        })
      }
      if (outgoing && !uncertainDelivery(error)) {
        storeAttempt(scope, id, null, outgoing.localId)
      }
    } finally {
      // Resume can create a new session. Move tab, draft and uncertain send
      // together after the attempt has settled, even if delivery failed.
      if (!attachments.isCurrent()) return
      saveDraft(scope, id, latestDraft.current)
      try {
        if (target !== id) {
          await attachments.transfer(target)
          migrated.current = true
          replaceSession(id, target)
        }
      } catch (error) {
        if (alive.current) setError(errorKey(error))
      } finally {
        attachments.release()
        if (alive.current) setBusy(false)
      }
    }
  }
  async function parkDraft() {
    if (latestDraft.current.pendingSchedule) return
    if (busy || editWorking || attempt || !session || !connected || attachments.loading || attachments.error)
      return
    if (!composerPark.pending && !latestDraft.current.text.trim() && !attachments.items.length) return
    if (!latestDraft.current.revision) updateDraft({ revision: crypto.randomUUID() })
    const submitted = { ...latestDraft.current }
    const generation = queueEditEpoch()
    const current = () => generation === queueEditEpoch() && !migrated.current && attachments.isCurrent()
    let selected = false
    setError('')
    try {
      saveDraft(scope, id, submitted)
      await parkComposerDraft({
        scope,
        sessionId: id,
        api: scopedApi,
        snapshot: async () => {
          const items = attachments.select()
          selected = true
          await Promise.all(items.map((item) => item.job))
          return {
            text: submitted.text,
            draftRevision: submitted.revision!,
            attachments: items.map((item) => ({
              id: item.value?.id ?? item.id,
              file: item.file,
              name: item.file.name,
              contentType: item.file.type,
              path: item.value?.path,
            })),
          }
        },
        onSaved: async (receipt) => {
          if (!alive.current || !current()) return false
          const sameDraft = () =>
            latestDraft.current.revision === receipt.draftRevision &&
            latestDraft.current.text === receipt.text
          const ids = attachments.items.map((item) => item.value?.id ?? item.id)
          const sameAttachments =
            ids.length === receipt.attachmentIds.length &&
            ids.every((attachmentId, index) => attachmentId === receipt.attachmentIds[index])
          // New typing or attachments belong to a new draft. Preserve them in full.
          if (sameDraft() && sameAttachments) {
            await attachments.clearSent(receipt.attachmentIds)
            if (!alive.current || !current()) return false
            if (sameDraft()) updateDraft({ text: '', pendingSchedule: null })
            saveDraft(scope, id, latestDraft.current)
            await finalizeMigratedScratchlistParkCleanup(scopedApi, id, receipt.attachments, true)
          }
          void queries.invalidateQueries({ queryKey: ['desktop-scratchlist', scope, id] })
          return true
        },
      })
    } catch (error) {
      if (alive.current && current())
        setError(
          error instanceof ApiError && [404, 405, 501].includes(error.status)
            ? 'This Hub does not support this operation, or the item is unavailable.'
            : error instanceof ApiError && error.code === 'scratchlist_at_cap'
              ? 'Scratchlist is full. Remove an entry and retry.'
              : error instanceof Error && error.message === 'SCRATCH_TEXT_TOO_LONG'
                ? 'Stored messages must be 10,000 characters or fewer.'
                : 'Could not save to scratchlist. Your draft is kept; retry saving.',
        )
    } finally {
      if (selected) attachments.release()
    }
  }
  async function resolveSendAttempt(operation: 'check' | 'cancel') {
    if (!attempt || busy || editWorking || !connected || attachments.loading) return
    const current = () => alive.current && !migrated.current && attachments.isCurrent()
    setBusy(true)
    setError('')
    try {
      // A failed cancellation or receipt lookup invalidates an earlier absence
      // check. Keep the receipt and require another check before any retry.
      storeAttempt(scope, id, { ...attempt, status: 'unconfirmed' })
      const result =
        operation === 'cancel'
          ? await cancelAttempt(scopedApi, id, attempt)
          : { status: await checkDelivery(scopedApi, id, attempt) }
      // Closing a tab or changing accounts leaves its receipt for the next
      // check; an old response must not overwrite another mounted draft.
      if (!current()) return
      if (result.status === 'cancelled') {
        removeOptimisticMessage(id, attempt.localId)
        storeAttempt(scope, id, null, attempt.localId)
      } else if (result.status === 'accepted' || result.status === 'invoked') {
        if (result.status === 'invoked') {
          appendOptimisticMessage(id, { ...result.message, status: 'sent' })
        }
        if (attachments.error) throw new Error('ATTACHMENTS_NOT_READY')
        await attachments.clearSent(attempt.attachments?.map((item) => item.id) ?? [])
        if (!current()) return
        if (
          latestDraft.current.text === attempt.text &&
          (!attempt.draftRevision || latestDraft.current.revision === attempt.draftRevision)
        ) {
          updateDraft({ text: '', pendingSchedule: null })
          setComposerExpanded(false)
          saveDraft(scope, id, latestDraft.current)
        }
        storeAttempt(scope, id, null, attempt.localId)
        if (result.status === 'invoked' && !loadAttempt(scope, id))
          setError('The agent already received this message. Its history is kept.')
      } else {
        const status = result.status === 'busy' ? 'indeterminate' : result.status
        storeAttempt(scope, id, { ...attempt, status })
        if (result.status === 'busy')
          setError('Cancellation is not confirmed. The message and draft are kept.')
      }
      await messages.refetch()
    } catch (error) {
      if (current()) setError(errorKey(error))
    } finally {
      if (current()) setBusy(false)
    }
  }
  async function restoreQueueEdit() {
    if (!queueEdit || busy || editWorking || attempt || attachments.loading || !connected) return
    const generation = queueEditEpoch()
    setEditWorking(true)
    setError('')
    try {
      if (queueEdit.state === 'checking') {
        const state = await scopedApi.getQueuedState(id, [queueEdit.localId])
        if (generation !== queueEditEpoch()) return
        if (state.invokedLocalMessages.some((message) => message.localId === queueEdit.localId)) {
          saveQueueEdit(scope, id, null, generation, queueEdit.localId)
          throw new Error('QUEUE_ALREADY_INVOKED')
        }
        if (
          state.queuedLocalIds.includes(queueEdit.localId) ||
          state.dispatchingLocalIds?.includes(queueEdit.localId) ||
          state.indeterminateLocalIds?.includes(queueEdit.localId)
        ) {
          saveQueueEdit(scope, id, null, generation, queueEdit.localId)
          throw new Error('QUEUE_STILL_PENDING')
        }
        saveQueueEdit(scope, id, { ...queueEdit, state: 'ready' })
        return
      }
      if (attachments.error) throw new Error('ATTACHMENTS_NOT_READY')
      const files: File[] = []
      for (const attachment of queueEdit.attachments) {
        const file = await unwrap(
          window.desktop.readFile({ kind: 'file', sessionId: id, path: attachment.path, scope }),
        )
        files.push(new File([file.bytes as BlobPart], attachment.filename, { type: attachment.mimeType }))
      }
      if (!alive.current || generation !== queueEditEpoch()) return
      await attachments.restore(files.map((file, index) => ({ id: queueEdit.attachments[index].id, file })))
      const existing = latestDraft.current.text
      updateDraft({
        text:
          !existing || existing === queueEdit.draftText ? queueEdit.text : `${existing}\n${queueEdit.text}`,
        pendingSchedule:
          queueEdit.scheduledAt && queueEdit.scheduledAt > Date.now()
            ? { type: 'absolute', ms: queueEdit.scheduledAt }
            : null,
      })
      saveDraft(scope, id, latestDraft.current)
      saveQueueEdit(scope, id, null, generation, queueEdit.localId)
      composer.current?.focus()
    } catch (error) {
      if (alive.current)
        setError(
          error instanceof Error && error.message === 'QUEUE_ALREADY_INVOKED'
            ? 'This message was already received by the agent.'
            : error instanceof Error && error.message === 'QUEUE_STILL_PENDING'
              ? 'This message is still queued. Try editing it again.'
              : errorKey(error),
        )
    } finally {
      if (alive.current) setEditWorking(false)
    }
  }
  const autoRestoredEdit = useRef<string | null>(null)
  useEffect(() => {
    if (
      queueEdit?.state !== 'ready' ||
      autoRestoredEdit.current === queueEdit.messageId ||
      attachments.loading ||
      !connected ||
      busy ||
      attempt ||
      editWorking
    )
      return
    autoRestoredEdit.current = queueEdit.messageId
    if (
      latestDraft.current.text === queueEdit.draftText &&
      latestDraft.current.revision === queueEdit.draftRevision
    )
      void restoreQueueEdit()
  }, [queueEdit, attachments.loading, connected, busy, attempt, editWorking])
  const links = useMemo(
    () => ({
      openSession,
      openFile,
      files: { scope, sessionId: id, workspacePath: session?.metadata?.path },
    }),
    [openSession, openFile, scope, id, session?.metadata?.path],
  )
  async function attachFiles(files: File[]) {
    if (latestDraft.current.pendingSchedule) return
    if (!files.length || busy || !connected || attempt || !session || attachments.loading) return
    await attachments.add(files)
    if (!session.active && !scratchlistOpen) {
      await action(async () => {
        const target = await scopedApi.resumeSession(id)
        if (target !== id) {
          await attachments.transfer(target)
          saveDraft(scope, id, latestDraft.current)
          migrated.current = true
          replaceSession(id, target)
        }
      }).catch(() => {})
    }
  }
  const title =
    session?.metadata?.name ||
    session?.metadata?.summary?.text ||
    session?.metadata?.promptTitle ||
    session?.metadata?.path.split('/').pop() ||
    id.slice(0, 8)
  if (query.isError && !session)
    return (
      <div className="empty-pane">
        <p className="error">{t(errorKey(query.error))}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t('Refresh')}
        </Button>
      </div>
    )
  return (
    <LinkContext.Provider value={links}>
      <div
        className={`chat ${hasQuestions && questionsExpanded ? 'questions-expanded' : ''} ${composerExpanded ? 'composer-expanded' : ''}`}
        data-testid={`chat-${id}`}
      >
        <header className="chat-header">
          <div className="agent-avatar">
            <Bot size={15} />
          </div>
          <div className="chat-heading">
            <h1>{title}</h1>
            <span>
              {session?.metadata?.flavor || 'Agent'} <span>·</span>{' '}
              {session?.model || session?.metadata?.path || t('Loading…')}
            </span>
          </div>
          {session && (
            <div className="session-timestamps">
              {(['createdAt', 'updatedAt'] as const).map((field) => {
                const formatted = formatShortDate(session[field], locale)
                const fullIso = session[field] ? new Date(session[field]).toISOString() : undefined
                const fullLocale = session[field]
                  ? new Date(session[field]).toLocaleString(locale)
                  : undefined
                const Icon = field === 'createdAt' ? Calendar : Clock
                const label = t(field === 'createdAt' ? 'Created at' : 'Updated at')
                return (
                  <span key={field} className="session-timestamp" title={`${label}: ${fullLocale ?? '—'}`}>
                    <Icon size={12} className="session-timestamp-icon" aria-hidden="true" />
                    <time data-testid={field} dateTime={fullIso}>
                      {formatted}
                    </time>
                  </span>
                )
              })}
            </div>
          )}
          <div className="chat-actions">
            <Button
              ref={outlineButton}
              variant="outline"
              size="sm"
              className="outline-toggle"
              aria-label={t('Conversation outline')}
              title={t('Conversation outline')}
              aria-expanded={outlineOpen}
              aria-controls={`outline-${id}`}
              onClick={() => {
                if (!outlineOpen) setQuestionsExpanded(false)
                setOutlineOpen((value) => !value)
              }}
            >
              <ListTree size={16} aria-hidden="true" />
            </Button>
            <button
              className="icon-button"
              aria-label={t('Session settings')}
              title={t('Session settings')}
              disabled={!session}
              onClick={() => setConfiguration(true)}
            >
              <SlidersHorizontal size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={t('Refresh')}
              title={t('Refresh')}
              onClick={() => void refresh()}
            >
              <RotateCcw size={14} />
            </button>
            <button
              className="icon-button"
              aria-label={t('Rename')}
              title={t('Rename')}
              disabled={!connected}
              onClick={() => setRename(true)}
            >
              <Pencil size={14} />
            </button>
            {session && !session.active ? (
              <button
                className="icon-button"
                aria-label={t('Delete session')}
                title={t('Delete session')}
                disabled={!connected || busy}
                onClick={() => setDeleting(true)}
              >
                <Trash2 size={14} />
              </button>
            ) : (
              <button
                className="icon-button"
                aria-label={t('Archive')}
                title={t('Archive')}
                disabled={!connected}
                onClick={() => setArchive(true)}
              >
                <Archive size={14} />
              </button>
            )}
          </div>
        </header>
        {session && configuration && (
          <SessionConfiguration
            key={session.id}
            scope={scope}
            session={session}
            connected={connected}
            onClose={() => setConfiguration(false)}
            refresh={() => query.refetch({ throwOnError: true })}
          />
        )}
        {hasQuestions && (
          <div className="question-toolbar">
            {questionsExpanded && <ComposerStatus session={session} connected={connected} />}
            <Button
              size="sm"
              variant="outline"
              aria-expanded={questionsExpanded}
              onClick={() => setQuestionsExpanded((value) => !value)}
            >
              {t(questionsExpanded ? 'Collapse questions' : 'Expand questions')}
            </Button>
          </div>
        )}
        <div className="transcript-area">
          <div className="transcript" ref={navigation.viewport} onScroll={navigation.onScroll} tabIndex={0}>
            <div ref={navigation.content}>
              {messages.hasMore && (
                <Button
                  className="load-history"
                  size="sm"
                  variant="outline"
                  disabled={messages.isLoadingMore || messages.isSyncingTail}
                  onClick={() => void navigation.loadEarlier()}
                >
                  {t(messages.isLoadingMore ? 'Loading…' : 'Load earlier messages')}
                </Button>
              )}
              {messages.warning && (
                <p role="alert" className="error">
                  {t('The request failed. Refresh and try again.')}
                </p>
              )}
              {messages.isSyncingTail && blocks.length === 0 && <p className="muted">{t('Loading…')}</p>}
              <HappyChatProvider value={chatContext}>
                <div className="happy-thread-messages">
                  {visibleBlocks
                    .filter((block) => block.kind !== 'tool-call' || !pendingIds.has(block.tool.id))
                    .map((block, index, rendered) => {
                      const key = chatBlockKey(block)
                      const trace = article.traces.get(key)
                      const owner = article.traceByBlock.get(key)
                      const showDate =
                        (index === 0 || block.kind === 'user-text') &&
                        (index === 0 ||
                          new Date(block.createdAt).toDateString() !==
                            new Date(rendered[index - 1].createdAt).toDateString())
                      return (
                        <Fragment key={key}>
                          {showDate && (
                            <div className="conversation-date">
                              <time dateTime={new Date(block.createdAt).toISOString()}>
                                {conversationDate.format(block.createdAt)}
                              </time>
                            </div>
                          )}
                          {trace && (
                            <ExecutionHistoryToggle
                              trace={trace}
                              expanded={!collapsedTraces.has(trace.id)}
                              controls={trace.blockKeys.map(navigation.anchorId).join(' ')}
                              onToggle={() =>
                                setCollapsedTraces((previous) => {
                                  const next = new Set(previous)
                                  if (next.has(trace.id)) next.delete(trace.id)
                                  else next.add(trace.id)
                                  return next
                                })
                              }
                            />
                          )}
                          <div
                            id={navigation.anchorId(key)}
                            className={`message-anchor ${navigation.located === key ? 'is-located' : ''}`}
                            data-message-kind={block.kind}
                            data-final-message={article.finalTextKeys.has(key) || undefined}
                            hidden={Boolean(owner && collapsedTraces.has(owner.id))}
                            tabIndex={-1}
                          >
                            {isToolGroupBlock(block) ? (
                              <div className="message-tool-group" data-presentation={block.presentationMode}>
                                <MemoToolGroupCard
                                  block={block}
                                  metadata={session?.metadata ?? null}
                                  appearance="article"
                                />
                              </div>
                            ) : (
                              <MessageBlock
                                block={block}
                                sessionId={session?.id}
                                metadata={session?.metadata ?? null}
                                disabled={!connected || busy}
                                done={messageDone}
                                expanded={draft.expanded.includes(block.id)}
                                onToggle={toggleBlock}
                              />
                            )}
                          </div>
                        </Fragment>
                      )
                    })}
                </div>
              </HappyChatProvider>
              {foregroundWork && (
                <div className="thinking-indicator">
                  <span />
                  <span />
                  <span />
                  {t('Thinking')}
                </div>
              )}
            </div>
          </div>
          {navigation.showLatest && (
            <Button
              className="jump-to-latest"
              variant="outline"
              size="sm"
              disabled={messages.isSyncingTail}
              onClick={() => {
                setOutlineOpen(false)
                navigation.followLatest()
                void messages.refetch()
              }}
            >
              <ArrowDownToLine size={14} aria-hidden="true" />
              {t('Back to latest messages')}
            </Button>
          )}
          {outlineOpen && (
            <div
              id={`outline-${id}`}
              ref={outlineContainer}
              className="outline-container"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  setOutlineOpen(false)
                  outlineButton.current?.focus()
                }
              }}
            >
              <ConversationOutlinePanel
                items={outlineItems}
                hasMoreMessages={messages.hasMore}
                isLoadingMoreMessages={messages.isLoadingMore || messages.isSyncingTail}
                onLoadMore={() => {
                  // Keep focus inside the panel when the loading button becomes disabled.
                  outlineContainer.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
                  void navigation.loadEarlier()
                }}
                onSelect={(item) => {
                  if (navigation.jumpToMessage(item.targetMessageId)) setOutlineOpen(false)
                }}
                onClose={() => {
                  setOutlineOpen(false)
                  outlineButton.current?.focus()
                }}
              />
            </div>
          )}
        </div>
        <div className="approval-area" tabIndex={-1} aria-label={t('Pending')}>
          {pending.map((block) => {
            const QuestionFooter = isRequestUserInputToolName(block.tool.name)
              ? RequestUserInputFooter
              : isAskUserQuestionToolName(block.tool.name)
                ? AskUserQuestionFooter
                : null
            return (
              <div key={block.id} className={QuestionFooter ? 'pending-question' : undefined}>
                {QuestionFooter ? (
                  <QuestionFooter
                    api={api}
                    sessionId={id}
                    tool={block.tool}
                    disabled={!connected || busy}
                    onDone={() => void refresh()}
                    scrollable={questionsExpanded}
                  />
                ) : (
                  <ToolCard
                    api={api}
                    sessionId={id}
                    metadata={session?.metadata ?? null}
                    terminalToolDisplayMode="compact"
                    disabled={!connected || busy}
                    onDone={() => void refresh()}
                    block={block}
                  />
                )}
              </div>
            )
          })}
        </div>
        {session?.agentState?.codexPlanProposalId &&
          draft.continuedPlanId !== session.agentState.codexPlanProposalId && (
            <div className="plan-actions">
              <Button
                size="sm"
                disabled={!connected || busy}
                onClick={() =>
                  void action(() =>
                    api.implementCodexPlan(id, session.agentState!.codexPlanProposalId!),
                  ).catch(() => {})
                }
              >
                {t('Implement plan')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  updateDraft({ continuedPlanId: session.agentState!.codexPlanProposalId! })
                  saveDraft(scope, id, latestDraft.current)
                  composer.current?.focus()
                }}
              >
                {t('Continue planning')}
              </Button>
            </div>
          )}
        {scratchlistOpen && (
          <Scratchlist
            scope={scope}
            sessionId={id}
            connected={connected}
            active={Boolean(session?.active && !controlledByUser)}
            onCompose={async (text, files) => {
              if (busy || attempt || attachments.loading || attachments.error)
                throw new Error('COMPOSER_BUSY')
              await attachments.add(files)
              updateDraft({ text: latestDraft.current.text ? `${latestDraft.current.text}\n${text}` : text })
              saveDraft(scope, id, latestDraft.current)
              setScratchlistOpen(false)
              requestAnimationFrame(() => composer.current?.focus())
            }}
          />
        )}
        {queueEdit && (
          <div className="queue-edit-recovery" role="status">
            <p>
              {t(
                queueEdit.state === 'checking'
                  ? 'Check cancellation before restoring this message.'
                  : 'Queued message cancelled. Restore it to edit and send again.',
              )}
            </p>
            <p className="queue-text">{queueEdit.text}</p>
            <Button
              size="sm"
              variant="outline"
              disabled={editWorking || busy || Boolean(attempt) || !connected || attachments.loading}
              onClick={() => void restoreQueueEdit()}
            >
              {t(queueEdit.state === 'checking' ? 'Check status' : 'Restore to composer')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={editWorking}
              onClick={() => saveQueueEdit(scope, id, null, undefined, queueEdit.localId)}
            >
              {t('Cancel')}
            </Button>
          </div>
        )}
        <QueuedMessages
          scope={scope}
          draftText={draft.text}
          draftRevision={draft.revision}
          editPending={Boolean(queueEdit)}
          sessionId={id}
          messages={messages.messages}
          canSteer={canSteer}
          commandContext={commandContext}
          compactionPendingMessageIds={session?.agentState?.codexCompactionPendingMessageIds ?? undefined}
          disabled={!connected || busy || editWorking || Boolean(attempt)}
        />
        <div className={`composer-wrap${attempt ? ' send-recovery' : ''}`}>
          <SendRecoveryNotice
            attempt={attempt}
            error={error}
            disabled={busy || editWorking || !connected || attachments.loading}
            onCheck={() => void resolveSendAttempt('check')}
            onRetry={() => void send(true)}
            onCancel={() => void resolveSendAttempt('cancel')}
            onResume={session && !session.active ? resumeArchivedSession : undefined}
          />
          <form
            className={`composer ${routesToScratchlist ? 'scratchlist-mode' : ''}`}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes('Files')) event.preventDefault()
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.files.length) return
              event.preventDefault()
              void attachFiles(Array.from(event.dataTransfer.files))
            }}
            onSubmit={(event) => {
              event.preventDefault()
              void send()
            }}
          >
            <div
              className="composer-editor-bar"
              title={t('Double-click the top bar to expand or collapse the editor')}
              onDoubleClick={(event) => {
                if (!(event.target as HTMLElement).closest('button')) toggleComposer()
              }}
            >
              <span className="composer-editor-grip" aria-hidden="true" />
              <button
                type="button"
                className="composer-editor-toggle"
                aria-expanded={composerExpanded}
                aria-controls={composerId}
                title={`${t(composerExpanded ? 'Collapse editor' : 'Expand editor')} · Ctrl+Shift+E`}
                onClick={toggleComposer}
              >
                {composerExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                {t(composerExpanded ? 'Collapse editor' : 'Expand editor')}
              </button>
            </div>
            <input
              ref={fileInput}
              type="file"
              disabled={
                !connected ||
                busy ||
                Boolean(attempt) ||
                !session ||
                attachments.loading ||
                Boolean(pendingSchedule)
              }
              multiple
              hidden
              aria-label={t('Upload files')}
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? [])
                event.currentTarget.value = ''
                void attachFiles(files)
              }}
            />
            {attachments.items.length > 0 && (
              <AttachmentTray
                items={attachments.items}
                disabled={busy || Boolean(attempt) || !connected}
                remove={attachments.remove}
                retry={attachments.retry}
                move={attachments.move}
              />
            )}
            {attachments.error && (
              <p className="error" role="alert">
                {t(attachments.error)}
              </p>
            )}
            {suggestions.length > 0 && !attempt && (
              <div
                className="command-menu"
                role="region"
                aria-label={t(suggestionQuery?.startsWith('@') ? 'Session references' : 'Native commands')}
              >
                <Autocomplete
                  suggestions={suggestions}
                  selectedIndex={selectedCommand}
                  onSelect={selectCommand}
                />
              </div>
            )}
            <textarea
              ref={composer}
              id={composerId}
              aria-label={t(routesToScratchlist ? 'Store an idea for later' : 'Send a message…')}
              placeholder={t(routesToScratchlist ? 'Store an idea for later' : 'Send a message…')}
              value={draft.text}
              readOnly={Boolean(attempt)}
              onFocus={() => setComposerFocused(true)}
              onBlur={() => setComposerFocused(false)}
              onSelect={(event) =>
                setSelection({
                  start: event.currentTarget.selectionStart,
                  end: event.currentTarget.selectionEnd,
                })
              }
              onPaste={(event) => {
                const files = Array.from(event.clipboardData.files).filter((file) =>
                  file.type.startsWith('image/'),
                )
                if (!files.length) return
                event.preventDefault()
                void attachFiles(files)
              }}
              onChange={(e) => {
                updateDraft({ text: e.target.value })
                setSelection({ start: e.target.selectionStart, end: e.target.selectionEnd })
                setDismissedMention(null)
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
                if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
                  e.preventDefault()
                  e.stopPropagation()
                  if (!e.repeat) toggleComposer()
                  return
                }
                if (suggestions.length > 0 && !attempt) {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault()
                    if (e.key === 'ArrowUp') previousCommand()
                    else nextCommand()
                    return
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setDismissedCommandQuery(draft.text)
                    setDismissedMention(mentionKey)
                    setCommandMenuOpen(false)
                    return
                  }
                  if (
                    (e.key === 'Tab' || e.key === 'Enter') &&
                    !e.ctrlKey &&
                    !e.metaKey &&
                    !e.shiftKey &&
                    !e.altKey &&
                    !e.repeat
                  ) {
                    e.preventDefault()
                    selectCommand(selectedCommand < 0 ? 0 : selectedCommand)
                    return
                  }
                }
                if (e.key === 'Escape' && composerExpanded) {
                  e.preventDefault()
                  e.stopPropagation()
                  toggleComposer()
                  return
                }
                if (e.key !== 'Enter') return
                if (e.repeat) {
                  e.preventDefault()
                  return
                }
                if (
                  !e.shiftKey &&
                  !e.altKey &&
                  (e.ctrlKey || e.metaKey || composerEnterBehavior === 'send')
                ) {
                  e.preventDefault()
                  void send()
                }
              }}
            />
            {pendingSchedule && (
              <div className="composer-schedule-summary" role="status">
                <Clock size={14} aria-hidden="true" />
                <span>
                  {pendingSchedule.type === 'preset'
                    ? t('Delay {{delay}} from when you click Send', {
                        delay: pendingSchedule.preset.slice(1),
                      })
                    : t('Scheduled for {{time}}', {
                        time: new Date(pendingSchedule.ms).toLocaleString(locale),
                      })}
                </span>
                <button type="button" disabled={Boolean(attempt)} onClick={() => changeSchedule(null)}>
                  {t('Clear schedule')}
                </button>
              </div>
            )}
            <InputTranslationControl scope={scope} session={session} connected={connected} />
            <div className="composer-context">
              <div className="composer-context-details">
                <ComposerStatus session={session} connected={connected} />
                <ContextUsage
                  size={reduced.latestUsage?.contextSize}
                  window={reduced.latestUsage?.contextWindow}
                  cacheRead={reduced.latestUsage?.cacheRead}
                  model={reduced.latestUsage?.model ?? session?.model}
                  flavor={session?.metadata?.flavor}
                />
              </div>
              <div className="composer-scratchlist-actions">
                <ScheduleSendButton
                  pendingSchedule={pendingSchedule}
                  onChange={changeSchedule}
                  disabled={
                    busy || editWorking || Boolean(attempt) || attachments.loading || !connected || !session
                  }
                  hasAttachments={attachments.items.length > 0}
                />
                <button
                  type="button"
                  className={`icon-button ${scratchlistOpen ? 'selected' : ''}`}
                  aria-label={t('Scratchlist')}
                  title={t(
                    !pendingSchedule && (draft.text.trim() || attachments.items.length)
                      ? 'Save to scratchlist'
                      : 'Scratchlist',
                  )}
                  aria-expanded={scratchlistOpen}
                  disabled={busy || editWorking || Boolean(attempt) || attachments.loading || !connected}
                  onClick={() => {
                    if (pendingSchedule) setScratchlistOpen(!scratchlistOpen)
                    else if (draft.text.trim() || attachments.items.length || composerPark.pending) {
                      setScratchlistOpen(true)
                      void parkDraft()
                    } else setScratchlistOpen(!scratchlistOpen)
                  }}
                >
                  <NotebookPen size={17} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t(scratchlistOpen ? 'Close scratchlist' : 'View scratchlist')}
                  title={t(scratchlistOpen ? 'Close scratchlist' : 'View scratchlist')}
                  aria-expanded={scratchlistOpen}
                  disabled={composerPark.working}
                  onClick={() => setScratchlistOpen(!scratchlistOpen)}
                >
                  {scratchlistOpen ? <X size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>
            </div>
            <div className="composer-toolbar">
              <div className="composer-toolbar-left">
                {session && (
                  <div className="session-mode-summary composer-pill-group">
                    {session.model && (
                      <button
                        type="button"
                        className="composer-pill"
                        onClick={() => setConfiguration(true)}
                        title={t('Session settings')}
                      >
                        <Bot size={12} aria-hidden="true" />
                        <span className="composer-pill-label">{session.model}</span>
                      </button>
                    )}
                    {(session.metadata?.flavor === 'codex' || session.metadata?.flavor === 'copilot') && (
                      <button
                        type="button"
                        className="composer-pill"
                        onClick={() => setConfiguration(true)}
                        title={t('Session settings')}
                      >
                        <span className="composer-pill-label">
                          {t('Mode')}:{' '}
                          {t(
                            session.metadata?.flavor === 'copilot'
                              ? getCopilotAgentModeLabel(session.copilotAgentMode ?? 'interactive')
                              : getCodexCollaborationModeLabel(session.collaborationMode ?? 'default'),
                          )}
                        </span>
                      </button>
                    )}
                    {getPermissionModesForFlavor(session.metadata?.flavor).length > 0 && (
                      <button
                        type="button"
                        className="composer-pill"
                        onClick={() => setConfiguration(true)}
                        title={t('Session settings')}
                      >
                        <Shield size={12} aria-hidden="true" />
                        <span className="composer-pill-label">
                          {t('Permission mode')}:{' '}
                          {session.permissionMode ? t(getPermissionModeLabel(session.permissionMode)) : '—'}
                        </span>
                      </button>
                    )}
                    {(supportsEffort(session.metadata?.flavor) ||
                      session.metadata?.flavor === 'codex' ||
                      session.metadata?.flavor === 'opencode' ||
                      session.metadata?.flavor === 'dsh') && (
                      <button
                        type="button"
                        className="composer-pill"
                        onClick={() => setConfiguration(true)}
                        title={t('Session settings')}
                      >
                        <Brain size={12} aria-hidden="true" />
                        <span className="composer-pill-label">
                          {t('Reasoning effort')}:{' '}
                          {(supportsEffort(session.metadata?.flavor)
                            ? session.effort
                            : getReasoningEffortForFlavor(
                                session.metadata?.flavor,
                                session.modelReasoningEffort,
                                session.effort,
                              )) || t('Default')}
                        </span>
                      </button>
                    )}
                  </div>
                )}
                <span className="small muted composer-enter-hint">
                  {session?.metadata?.flavor || 'Agent'} <span>·</span>{' '}
                  {t(
                    routesToScratchlist
                      ? composerEnterBehavior === 'send'
                        ? 'Enter saves · Shift+Enter adds a line'
                        : 'Enter adds a line · Ctrl+Enter saves'
                      : composerEnterBehavior === 'send'
                        ? 'Enter sends · Shift+Enter adds a line'
                        : 'Enter adds a line · Ctrl+Enter sends',
                  )}
                </span>
              </div>
              <div className="inline-actions">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={t('Upload files')}
                  title={t('Upload files')}
                  disabled={
                    !connected ||
                    busy ||
                    Boolean(attempt) ||
                    !session ||
                    attachments.loading ||
                    Boolean(pendingSchedule)
                  }
                  onClick={() => fileInput.current?.click()}
                >
                  <Paperclip size={14} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(attempt)}
                  onClick={() => {
                    setCommandMenuOpen((value) => !value)
                    composer.current?.focus()
                  }}
                >
                  {t('Native commands')}
                </Button>
                {canSteer &&
                  !scratchlistOpen &&
                  !pendingSchedule &&
                  !isComposerCommand(draft.text, commandContext) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={
                        !connected ||
                        busy ||
                        editWorking ||
                        (!draft.text.trim() && !attachments.items.length) ||
                        !attachments.ready ||
                        Boolean(attempt)
                      }
                      onClick={() => void send(false, 'steer')}
                    >
                      {t('Insert into current turn')}
                    </Button>
                  )}
                {session?.active && hasForegroundWork(session) && !scratchlistOpen && !pendingSchedule && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      !connected ||
                      busy ||
                      editWorking ||
                      (!draft.text.trim() && !attachments.items.length) ||
                      !attachments.ready ||
                      Boolean(attempt)
                    }
                    onClick={() => void send(false, 'queue')}
                  >
                    {t('Queue for next turn')}
                  </Button>
                )}
                {session?.active && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!connected || busy}
                    onClick={() => void action(() => api.abortSession(id)).catch(() => {})}
                  >
                    <Square size={12} />
                    {t('Stop')}
                  </Button>
                )}
                {session && !session.active && !attempt && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!connected || busy || editWorking || attachments.loading}
                    onClick={resumeArchivedSession}
                  >
                    {t('Resume')}
                  </Button>
                )}
                <Button
                  type="submit"
                  size="sm"
                  title={
                    !routesToScratchlist && !pendingSchedule
                      ? t('Send using the Hub default: Queue or Steer.')
                      : undefined
                  }
                  className={routesToScratchlist ? 'composer-park-button' : undefined}
                  disabled={
                    !connected ||
                    busy ||
                    editWorking ||
                    (!draft.text.trim() &&
                      !attachments.items.length &&
                      !(routesToScratchlist && composerPark.pending)) ||
                    Boolean(attempt) ||
                    !session ||
                    attachments.loading ||
                    (routesToScratchlist
                      ? Boolean(attachments.error)
                      : session.active && !attachments.ready) ||
                    (Boolean(pendingSchedule) && attachments.items.length > 0)
                  }
                >
                  {routesToScratchlist ? (
                    <NotebookPen size={15} />
                  ) : pendingSchedule ? (
                    <Clock size={15} />
                  ) : (
                    <ArrowUp size={15} />
                  )}
                  {t(
                    routesToScratchlist
                      ? composerPark.working
                        ? 'Saving…'
                        : composerPark.pending
                          ? 'Retry saving'
                          : 'Save to scratchlist'
                      : 'Send',
                  )}
                </Button>
              </div>
            </div>
          </form>
        </div>
        <RenameSessionDialog
          isOpen={rename}
          onClose={() => setRename(false)}
          currentName={title}
          isPending={busy}
          onRename={(name) => action(() => api.renameSession(id, name))}
        />
        <ConfirmDialog
          isOpen={archive}
          onClose={() => setArchive(false)}
          title={t('Archive this session?')}
          description={t('This stops the active session and keeps its history.')}
          confirmLabel={t('Archive')}
          confirmingLabel={t('Working…')}
          isPending={busy || !session}
          onConfirm={() =>
            action(async () => {
              if (!session) throw new Error('HTTP_404')
              const beforeArchive = toSessionSummary(session)
              await api.archiveSession(id)
              await sessionArchived(id, beforeArchive)
            })
          }
        />
        <ConfirmDialog
          isOpen={deleting}
          onClose={() => {
            if (!busy) setDeleting(false)
          }}
          title={t('Delete this session?')}
          description={t(
            'Permanently delete “{{name}}” and its messages, scratchlist and attachments? This cannot be undone.',
            { name: title },
          )}
          confirmLabel={t('Delete session')}
          confirmingLabel={t('Working…')}
          isPending={busy || !connected || !session || session.active}
          destructive
          onConfirm={async () => {
            if (busy || !connected || !session || session.active) return
            setBusy(true)
            try {
              await api.deleteSession(id)
              migrated.current = true
              sessionDeleted(id)
            } catch (cause) {
              throw new Error(t(errorKey(cause)))
            } finally {
              setBusy(false)
            }
          }}
        />
      </div>
    </LinkContext.Provider>
  )
}

function ExecutionHistoryToggle({
  trace,
  expanded,
  controls,
  onToggle,
}: {
  trace: ExecutionTrace
  expanded: boolean
  controls: string
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const { t: web } = useHapiTranslation()
  return (
    <button
      type="button"
      className="execution-summary"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onToggle}
    >
      <ChevronRight size={12} className="disclosure-chevron" aria-hidden="true" />
      <span>
        {trace.durationMs != null
          ? t('Worked for {{duration}}', { duration: formatDuration(trace.durationMs) })
          : t('Execution history')}
      </span>
      {trace.toolCount > 0 && <small>{web('toolGroup.toolCount', { n: trace.toolCount })}</small>}
    </button>
  )
}

const MessageBlock = memo(function MessageBlock({
  block,
  sessionId,
  metadata,
  disabled,
  done,
  expanded,
  onToggle,
}: {
  block: ChatBlock
  sessionId?: string
  metadata: Session['metadata']
  disabled: boolean
  done: () => void
  expanded: boolean
  onToggle: (id: string) => void
}) {
  const { t } = useTranslation()
  const reasoningId = useId()
  const { t: web } = useHapiTranslation()
  const toggle = () => onToggle(block.id)
  if (block.kind === 'tool-call')
    return (
      <ToolMessage
        block={block}
        sessionId={sessionId}
        metadata={metadata}
        disabled={disabled}
        done={done}
        expanded={expanded}
        onToggle={onToggle}
      />
    )
  if (block.kind === 'agent-reasoning')
    return (
      <div className="reasoning">
        <button
          type="button"
          className="disclosure"
          onClick={toggle}
          aria-expanded={expanded}
          aria-controls={expanded ? reasoningId : undefined}
        >
          <Brain size={14} aria-hidden="true" />
          {t('Thinking')}
          <ChevronRight size={12} className="disclosure-chevron" aria-hidden="true" />
        </button>
        {expanded && (
          <div id={reasoningId}>
            <MarkdownRenderer content={block.text} />
          </div>
        )}
      </div>
    )
  if (block.kind === 'user-text' && isObject(block.meta) && block.meta.sentFrom === 'hapi-system')
    return <SystemMessage block={block} />
  if (block.kind === 'user-text' || block.kind === 'agent-text')
    return <TextMessage block={block} metadata={metadata} />
  if (block.kind === 'cli-output')
    return (
      <div className="message">
        <CodeBlock code={block.text} language="text" scrollY />
      </div>
    )
  if (block.kind === 'agent-event') {
    const event = block.event
    if (event.type === 'modelError' || event.type === 'modelErrorBridged')
      return <ModelErrorEvent event={event} />
    if (event.type === 'compact-summary') return <CompactSummary event={event} />
    const commandFeedback = [
      'compact',
      'microcompact',
      'thread-goal-updated',
      'thread-goal-cleared',
      'permission-mode-changed',
    ].includes(event.type)
    const text =
      'message' in event && typeof event.message === 'string'
        ? event.message
        : commandFeedback
          ? getEventPresentation(event).text
          : null
    if (!text) return null
    return (
      <div className={`event-message ${block.event.type === 'error' ? 'error' : ''}`}>
        <MarkdownRenderer content={text} />
      </div>
    )
  }
  if (block.kind === 'codex-review')
    return (
      <details className="message">
        <summary>{t('Review plan')}</summary>
        <CodeBlock code={JSON.stringify(block.review, null, 2)} language="json" scrollY />
      </details>
    )
  if (block.kind === 'generated-image' && sessionId)
    return <GeneratedMediaCard key={`${sessionId}:${block.imageId}`} sessionId={sessionId} block={block} />
  return null
})
