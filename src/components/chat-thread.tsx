import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Paperclip } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { customerGreeting, supportSenderLabel, withoutCustomerGreeting } from '@/lib/customer-greeting'
import type { ChatAttachment, ChatAttachmentDraft } from '@/lib/chat-message'
import type { ChatTypingTarget } from '@/lib/chat.functions'
import { checkOrderFile, formatBytes, orderFileAccept } from '@/lib/orders'
import { useChatTyping } from '@/lib/use-chat-typing'
import { withoutWriterGreeting, writerGreeting } from '@/lib/writers'
import { checkWriterPrivateFile, writerChatFormats, writerFileAccept } from '@/lib/writer-private-files'
import { MessageTime } from './local-time'
import { RemoveFromPortal } from './remove-from-portal'
import { StaffAvatar } from './staff-avatar'

export type ChatMessage = {
  id: number
  sender: string
  supportName: string | null
  writerName?: string | null
  supportAvatarId?: string | null
  body: string
  at: string
  readAt?: string | null
  fileUploaded?: boolean
  attachment?: ChatAttachment | null
  viaAva?: boolean
  avaTopic?: string | null
}

function mergeMessages(current: ChatMessage[] | null, rows: ChatMessage[]) {
  if (!current) return rows
  const seen = new Map(current.map(({ id, readAt }) => [id, readAt]))
  return rows.map((row) => ({
    ...row,
    readAt: row.readAt ?? seen.get(row.id) ?? row.readAt,
  }))
}

export function ChatThread({
  load,
  feed,
  send,
  markRead,
  markReadOnOpen = false,
  onRead,
  removeReply,
  ownSender,
  ownLabel = 'You',
  otherLabel,
  senderLabels,
  emptyText,
  replyNotice,
  typingTarget,
  canAttach = false,
  writerAttachments = false,
  writerConversation = false,
}: {
  load?: () => Promise<ChatMessage[]>
  feed?: { messages: ChatMessage[] | null; error: boolean; refresh: () => void }
  send: (body: string, attachment?: ChatAttachmentDraft) => Promise<unknown>
  markRead?: (through: number) => Promise<unknown>
  markReadOnOpen?: boolean
  onRead?: () => void
  removeReply?: (id: number) => Promise<unknown>
  ownSender: string
  ownLabel?: string
  otherLabel: string
  senderLabels?: Record<string, string>
  emptyText: string
  replyNotice?: string
  typingTarget?: ChatTypingTarget
  canAttach?: boolean
  writerAttachments?: boolean
  writerConversation?: boolean
}) {
  const supportSender = writerConversation ? 'staff' : 'support'
  const composingAsSupport = ownSender === 'agent' || ownSender === supportSender
  const greeting = writerConversation ? writerGreeting : customerGreeting
  const withoutGreeting = writerConversation ? withoutWriterGreeting : withoutCustomerGreeting
  const [loadedMessages, setMessages] = useState<ChatMessage[] | null>(null)
  const messages = feed ? feed.messages : loadedMessages
  const refreshFeed = feed?.refresh
  const [body, setBody] = useState('')
  const [attachment, setAttachment] = useState<ChatAttachmentDraft | null>(null)
  const [attachmentError, setAttachmentError] = useState('')
  const draft = composingAsSupport ? withoutGreeting(body) : body.trim()
  const [pending, setPending] = useState(false)
  const [sendError, setSendError] = useState(false)
  const [pollError, setLoadError] = useState(false)
  const loadError = feed?.error ?? pollError
  const [inView, setInView] = useState(false)
  const { noteTyping, peerTyping } = useChatTyping(replyNotice ? undefined : typingTarget, inView)
  const [readError, setReadError] = useState(false)
  const [reading, setReading] = useState(false)
  const [markedThrough, setMarkedThrough] = useState(0)
  const log = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const markPending = useRef(false)
  const latestLoad = useRef(0)
  const lastMessageId = messages?.at(-1)?.id
  const unreadThrough = messages?.reduce<number | undefined>(
    (latest, message) =>
      message.sender !== ownSender && message.readAt === null ? message.id : latest,
    undefined,
  )

  const confirmRead = useCallback(async (through: number) => {
    if (!markRead || markPending.current || through <= markedThrough) return
    markPending.current = true
    setReading(true)
    setReadError(false)
    try {
      await markRead(through)
      setMarkedThrough(through)
      onRead?.()
    } catch {
      setReadError(true)
    } finally {
      markPending.current = false
      setReading(false)
    }
  }, [markRead, markedThrough, onRead])

  useEffect(() => {
    if (!markRead || !log.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting && entry.intersectionRatio >= 0.25)
    }, { threshold: 0.25 })
    observer.observe(log.current)
    return () => observer.disconnect()
  }, [markRead])

  useEffect(() => {
    if ((!inView && !markReadOnOpen) || readError || reading || !unreadThrough) return
    const frame = requestAnimationFrame(() => {
      if (!document.hidden && (markReadOnOpen || document.hasFocus())) void confirmRead(unreadThrough)
    })
    return () => cancelAnimationFrame(frame)
  }, [messages, inView, markReadOnOpen, readError, reading, unreadThrough, confirmRead])

  useEffect(() => {
    if (lastMessageId && log.current)
      log.current.scrollTop = log.current.scrollHeight
  }, [lastMessageId])

  const refresh = useCallback(async (isActive: () => boolean = () => true) => {
    if (refreshFeed) {
      refreshFeed()
      return
    }
    if (!load) return
    const request = ++latestLoad.current
    try {
      const rows = await load()
      if (!isActive() || request !== latestLoad.current) return
      setMessages((current) => mergeMessages(current, rows))
      setLoadError(false)
      setReadError(false)
    } catch {
      if (isActive() && request === latestLoad.current) setLoadError(true)
    }
  }, [load, refreshFeed])

  useEffect(() => {
    if (!load) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      if (!document.hidden) await refresh(() => active)
      if (active) timer = setTimeout(poll, 6000)
    }
    void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [load, refresh])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if ((!draft && !attachment) || pending) return
    noteTyping(false)
    setPending(true)
    setSendError(false)
    try {
      if (attachment) await send(draft, attachment)
      else await send(draft)
      setBody('')
      setAttachment(null)
      if (unreadThrough) void confirmRead(unreadThrough)
      await refresh()
    } catch {
      setSendError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-3">
      <div
        ref={log}
        className="max-h-72 overflow-auto rounded-lg border bg-muted/30 p-3"
        role="log"
        aria-label="Conversation"
      >
        {messages === null && !loadError && (
          <p className="text-sm text-muted-foreground">Loading messages…</p>
        )}
        {messages?.length === 0 && (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        )}
        <ol className="space-y-3">
          {messages?.map((message) => {
            const ownMessage = message.sender === ownSender
            const fromSupport = message.sender === 'agent' || message.sender === supportSender
            const namedWriter = writerConversation && message.sender === 'writer' ? message.writerName : null
            const label = message.fileUploaded ? 'File upload' : fromSupport
              ? supportSenderLabel(message.supportName) : namedWriter || (ownMessage ? ownLabel : (senderLabels?.[message.sender] ?? otherLabel))
            return (
              <li
                key={message.id}
                className={`w-fit min-w-32 max-w-[94%] rounded-lg border px-3 py-2 ${
                  fromSupport ? 'border-chat-support-border bg-chat-support' : 'border-chat-customer-border bg-chat-customer'
                } ${ownMessage ? 'ml-auto rounded-tr-sm' : 'mr-auto rounded-tl-sm'}`}
              >
                <div className="mb-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    {fromSupport && <StaffAvatar avatarId={message.supportAvatarId} name={message.supportName} />}
                    <p className="break-words text-xs font-semibold">{label}</p>
                  </div>
                  <MessageTime at={message.at} />
                </div>
                {fromSupport && <p className="mb-2 text-sm">{greeting}</p>}
                {message.viaAva && (
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Forwarded by Ava{composingAsSupport && message.avaTopic ? ` · ${message.avaTopic}` : ''}
                  </p>
                )}
                {message.body && <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed">
                  {fromSupport ? withoutGreeting(message.body) : message.body}
                </p>}
                {message.attachment && (
                  <a href={message.attachment.href} className="mt-2 flex w-fit max-w-full items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-sm text-primary hover:underline dark:text-foreground" download>
                    <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="wrap-anywhere">{message.attachment.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(message.attachment.size)}</span>
                  </a>
                )}
                {ownMessage && message.readAt !== undefined && (
                  <p className={`mt-1 text-right text-xs ${
                    message.readAt
                      ? 'font-semibold text-sky-700 dark:text-sky-300'
                      : 'text-muted-foreground'
                  }`}>
                    {message.readAt ? 'Read' : 'Delivered'}
                  </p>
                )}
                {removeReply && fromSupport && ownMessage && (
                  <div className="mt-2 flex justify-end">
                    <RemoveFromPortal item="message" onRemove={async () => {
                      await removeReply(message.id)
                      setMessages((current) => current?.filter(({ id }) => id !== message.id) ?? null)
                      onRead?.()
                      void refresh()
                    }} />
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </div>
      {peerTyping && (
        <p role="status" className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <span aria-hidden="true" className="flex items-center gap-1">
            <span className="size-1.5 animate-bounce rounded-full bg-current motion-reduce:animate-none" />
            <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:120ms] motion-reduce:animate-none" />
            <span className="size-1.5 animate-bounce rounded-full bg-current [animation-delay:240ms] motion-reduce:animate-none" />
          </span>
          {otherLabel} is typing…
        </p>
      )}
      {markRead && unreadThrough && unreadThrough > markedThrough && lastMessageId && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={reading}
          onClick={() => void confirmRead(lastMessageId)}
        >
          Mark as read
        </Button>
      )}
      {readError && (
        <p className="text-sm text-destructive" role="status">
          Couldn’t mark the messages as read. Try again.
        </p>
      )}
      {loadError && (
        <p className="text-sm text-destructive" role="status">
          Messages couldn’t load. Retrying…
        </p>
      )}
      {sendError && (
        <p className="text-sm text-destructive" role="alert">
          Message couldn’t be sent. Please try again.
        </p>
      )}
      {replyNotice ? (
        <p className="text-sm text-muted-foreground">{replyNotice}</p>
      ) : (
        <form onSubmit={submit} className="space-y-2">
          {composingAsSupport && <p className="text-sm font-medium">{greeting}</p>}
          <Textarea
            aria-label="Message"
            placeholder="Write a message"
            className="max-h-48 overflow-y-auto"
            rows={2}
            value={body}
            onChange={(event) => {
              const value = event.currentTarget.value
              setBody(value)
              noteTyping(!pending && Boolean(value.trim()))
            }}
            onBlur={() => noteTyping(false)}
            required={!attachment}
          />
          {attachment && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 wrap-anywhere">{attachment.file.name}</span>
              <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setAttachment(null)}>Remove attachment</Button>
            </div>
          )}
          {attachmentError && <p role="alert" className="text-sm text-destructive">{attachmentError}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={pending || (!draft && !attachment)} size="sm">
              {pending ? 'Sending…' : 'Send message'}
            </Button>
            {canAttach && (
              <>
                <input ref={fileInput} type="file" aria-label="Chat attachment" className="hidden" accept={writerAttachments ? writerFileAccept(writerChatFormats) : orderFileAccept}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (!file) return
                    if (!(writerAttachments ? checkWriterPrivateFile(file, writerChatFormats) : checkOrderFile(file))) {
                      setAttachmentError(writerAttachments ? 'Choose a supported file up to 20 MB.' : 'Choose a supported file up to 4 MB.')
                      return
                    }
                    setAttachmentError('')
                    setAttachment({ file, id: crypto.randomUUID() })
                  }} />
                <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => fileInput.current?.click()}>
                  <Paperclip /> Attach file
                </Button>
                <span className="text-xs text-muted-foreground">{writerAttachments ? 'Up to 20 MB' : 'Up to 4 MB'}</span>
              </>
            )}
          </div>
        </form>
      )}
    </div>
  )
}
