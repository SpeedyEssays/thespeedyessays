import { useCallback, useEffect, useRef, useState } from 'react'
import { MessageCircle, Volume2, X } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { AvaChat, avaAvatar, readAvaSession } from '@/components/ava-chat'
import { UnreadBadge } from '@/components/chat-indicators'
import { SupportChatPanel, supportGreeting, useWebsiteSupportChat } from '@/components/website-support-chat'
import { getServerUser } from '@/lib/identity.functions'
import { getOnlineSupport } from '@/lib/staff-presence.functions'
import { useInboxData } from '@/lib/use-inbox-data'

const priceGreeting = 'Looking for a better price? Tell me what you need, and I’ll see what I can do.'
const greetingDismissed = 'se-chat-greeting-dismissed'
const alertPlayed = 'se-chat-pop-played'

type VisitorAccess = { kind: 'customer' | 'visitor'; identity: string; history: ReturnType<typeof readAvaSession> }
type ChatAccess = { kind: 'checking' } | { kind: 'staff' } | { kind: 'writer' } | VisitorAccess

export function VisitorChat({ identity, initialHistory, canAttach, onRead }: {
  identity: string
  initialHistory?: ReturnType<typeof readAvaSession>
  canAttach?: boolean
  onRead?: () => void
}) {
  const [history, setHistory] = useState(initialHistory)
  const [mode, setMode] = useState<'ava' | 'support'>(initialHistory && !initialHistory.transferred ? 'ava' : 'support')
  const inbox = useWebsiteSupportChat()
  const unread = inbox.data?.messages.filter((message) => message.sender === 'agent' && message.readAt === null).length

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Choose chat">
        <Button size="sm" type="button" aria-pressed={mode === 'ava'} aria-controls="chat-ava" variant={mode === 'ava' ? 'default' : 'ghost'} onClick={() => {
          if (!history) setHistory(readAvaSession(identity))
          setMode('ava')
        }}>
          <img src={avaAvatar} alt="" width={20} height={20} className="size-5 rounded-full" /> Ava
        </Button>
        <Button size="sm" type="button" aria-pressed={mode === 'support'} aria-controls="chat-team" variant={mode === 'support' ? 'default' : 'ghost'} onClick={() => setMode('support')}>
          <MessageCircle /> Support <UnreadBadge count={unread} />
        </Button>
      </div>
      <div id="chat-ava" hidden={mode !== 'ava'}>
        {history && <AvaChat
          identity={identity}
          initialSession={history}
          onSupport={() => setMode('support')}
          onHandoff={() => {
            inbox.refresh()
            setMode('support')
          }}
        />}
      </div>
      <div id="chat-team" hidden={mode !== 'support'}>
        <SupportChatPanel inbox={inbox} canAttach={canAttach} onRead={onRead} active={mode === 'support'} />
      </div>
    </div>
  )
}

export function ChatWidget() {
  const [open, setOpen] = useState(false)
  const [chatAccess, setChatAccess] = useState<ChatAccess>({ kind: 'checking' })
  const [showGreeting, setShowGreeting] = useState(false)
  const greetingTimer = useRef<number | undefined>(undefined)
  const audio = useRef<HTMLAudioElement>(null)
  const played = useRef(false)
  const playing = useRef(false)
  const { data: availability, error } = useInboxData(getOnlineSupport, 30_000, showGreeting || open)
  const supportName = error ? null : availability?.name

  const playAlert = useCallback((replay = false) => {
    const clip = audio.current
    if (!clip || playing.current || !clip.paused || document.hidden) return
    if (!replay) {
      if (played.current) return
      try {
        if (sessionStorage.getItem(alertPlayed)) return
      } catch {
        // The in-memory flag still prevents repeat playback on this page.
      }
    }
    playing.current = true
    clip.currentTime = 0
    void clip.play().then(() => {
      played.current = true
      try {
        sessionStorage.setItem(alertPlayed, '1')
      } catch {
        // Storage is optional for the alert.
      }
    }).catch(() => {
      // Playback can be retried from a user interaction.
    }).finally(() => {
      playing.current = false
    })
  }, [])

  useEffect(() => {
    try {
      if (sessionStorage.getItem(greetingDismissed)) return
    } catch {
      // The greeting still works when browser storage is unavailable.
    }
    greetingTimer.current = window.setTimeout(() => setShowGreeting(true), 900)
    return () => window.clearTimeout(greetingTimer.current)
  }, [])

  useEffect(() => {
    if (!showGreeting || open) return
    function afterInteraction(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest('[data-chat-control]')) return
      playAlert()
    }
    playAlert()
    document.addEventListener('click', afterInteraction)
    return () => document.removeEventListener('click', afterInteraction)
  }, [open, showGreeting, playAlert])

  function dismissGreeting() {
    window.clearTimeout(greetingTimer.current)
    setShowGreeting(false)
    try {
      sessionStorage.setItem(greetingDismissed, '1')
    } catch {
      // The user can still close the greeting for this page.
    }
  }

  return (
    <div className="fixed right-4 bottom-4 z-40 sm:right-6 sm:bottom-6">
      <audio ref={audio} src="/chat-pop.mp3" preload="none" />
      {showGreeting && !open && (
        <aside
          aria-label="Live chat greeting"
          className="mb-2 w-[min(24rem,calc(100vw-2rem))] rounded-xl border bg-card p-3 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="pt-1 text-sm" aria-live="polite">
              {supportName ? (
                <>
                  <p className="mb-1 flex items-center gap-2 font-semibold">
                    <span aria-hidden="true" className="size-2.5 rounded-full bg-success" />
                    {supportName} is online
                  </p>
                  <p>{priceGreeting}</p>
                </>
              ) : (
                <p>{supportGreeting}</p>
              )}
            </div>
            <div className="flex shrink-0">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="Play chat alert"
                data-chat-control
                onClick={() => playAlert(true)}
              >
                <Volume2 />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="Dismiss chat greeting"
                data-chat-control
                onClick={() => {
                  audio.current?.pause()
                  dismissGreeting()
                }}
              >
                <X />
              </Button>
            </div>
          </div>
        </aside>
      )}
      {open && (
        <aside
          id="support-chat"
          aria-label="Live chat"
          className="mb-3 max-h-[calc(100dvh-5rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border bg-card p-4 shadow-xl"
        >
          <h2 className="mb-3 text-lg font-semibold">Live chat</h2>
          {supportName && (
            <p className="mb-3 flex items-center gap-2 text-sm font-medium">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-success" />
              {supportName} is online
            </p>
          )}
          {chatAccess.kind === 'checking' ? (
            <p role="status" className="text-sm text-muted-foreground">Opening chat…</p>
          ) : chatAccess.kind === 'staff' ? (
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin" search={{ tab: 'chat' }}>Open staff chat inbox</Link>
            </Button>
          ) : chatAccess.kind === 'writer' ? (
            <Button variant="outline" size="sm" asChild>
              <Link to="/writers">Open WritersWave</Link>
            </Button>
          ) : (
            <VisitorChat identity={chatAccess.identity} initialHistory={chatAccess.history} canAttach={chatAccess.kind === 'customer'} />
          )}
        </aside>
      )}
      <Button
        type="button"
        className="ml-auto flex rounded-full shadow-lg"
        aria-expanded={open}
        aria-controls={open ? 'support-chat' : undefined}
        data-chat-control
        onClick={() => {
          if (!open) {
            playAlert()
            setChatAccess({ kind: 'checking' })
            void getServerUser().then(
              (user) => {
                if (user?.isWriter) {
                  setChatAccess({ kind: 'writer' })
                  return
                }
                if (user?.isAdmin) {
                  setChatAccess({ kind: 'staff' })
                  return
                }
                const identity = user?.id ?? 'visitor'
                setChatAccess({ kind: user ? 'customer' : 'visitor', identity, history: readAvaSession(identity) })
              },
              () => setChatAccess({ kind: 'visitor', identity: 'visitor', history: readAvaSession('visitor') }),
            )
          }
          dismissGreeting()
          setOpen(!open)
        }}
      >
        {open ? <X /> : <MessageCircle />} {open ? 'Close chat' : 'Live chat'}
      </Button>
    </div>
  )
}
