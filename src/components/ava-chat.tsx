import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Send } from "lucide-react";
import { EndChat } from "@/components/end-chat";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  avaAnswers,
  avaCategories,
  avaTopics,
  findAvaTopic,
  getAvaAnswer,
  popularAvaTopics,
  type AvaTopic,
} from "@/lib/ava-help";
import { chatPayload } from "@/lib/chat-message";
import { sendVisitorChat } from "@/lib/chat.functions";
import { closedChatVisibilityMs } from "@/lib/website-chat";

export const avaAvatar = "/img/ava-avatar.webp";
type AvaTurn = { question: string; topic: AvaTopic; at: string };
type AvaSession = {
  turns: AvaTurn[];
  endedAt: number | null;
  transferred: boolean;
};
const emptySession: AvaSession = {
  turns: [],
  endedAt: null,
  transferred: false,
};

function sessionKey(identity: string) {
  return "se-ava-session:" + identity;
}

export function readAvaSession(identity: string): AvaSession {
  try {
    const value = JSON.parse(
      sessionStorage.getItem(sessionKey(identity)) ?? "null",
    ) as AvaSession | null;
    if (
      !value ||
      !Array.isArray(value.turns) ||
      typeof value.transferred !== "boolean"
    )
      return emptySession;
    if (
      value.endedAt &&
      (!Number.isFinite(value.endedAt) ||
        Date.now() - value.endedAt >= closedChatVisibilityMs)
    )
      return emptySession;
    const turns = value.turns.filter(
      (turn) =>
        typeof turn?.question === "string" &&
        typeof turn.at === "string" &&
        Object.hasOwn(avaAnswers, turn.topic),
    );
    return { ...value, turns: turns.slice(-24) };
  } catch {
    return emptySession;
  }
}

export function AvaChat({
  identity,
  initialSession,
  onSupport,
  onHandoff,
}: {
  identity: string;
  initialSession: AvaSession;
  onSupport: () => void;
  onHandoff: () => void;
}) {
  const [session, setSession] = useState(initialSession);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [retry, setRetry] = useState<{ id: string; question: string } | null>(
    null,
  );
  const transferPending = useRef(false);
  const log = useRef<HTMLDivElement>(null);
  const previousTopic = session.turns.reduce<AvaTopic | undefined>(
    (latest, { topic }) =>
      topic === "welcome" || topic === "thanks" ? latest : topic,
    undefined,
  );
  const lastAt = session.turns.at(-1)?.at;

  function save(next: AvaSession) {
    setSession(next);
    try {
      sessionStorage.setItem(sessionKey(identity), JSON.stringify(next));
    } catch {
      // The chat keeps its context in memory even if storage is unavailable.
    }
  }

  useEffect(() => {
    if (lastAt && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lastAt]);

  useEffect(() => {
    if (!session.endedAt) return;
    const timer = window.setTimeout(
      () => {
        setSession(emptySession);
        try {
          sessionStorage.removeItem(sessionKey(identity));
        } catch {
          // The timed reset still works in memory.
        }
      },
      Math.max(0, session.endedAt + closedChatVisibilityMs - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [identity, session.endedAt]);

  async function forward(question: string, id: string = crypto.randomUUID()) {
    if (session.transferred || session.endedAt || transferPending.current)
      return;
    transferPending.current = true;
    setSending(true);
    setRetry(null);
    try {
      await sendVisitorChat({
        data: chatPayload({
          body: question,
          handoffId: id,
          avaTopic: previousTopic ? getAvaAnswer(previousTopic).question : "",
        }),
      });
      save({ ...session, transferred: true });
      setDraft("");
      onHandoff();
    } catch {
      setRetry({ id, question });
    } finally {
      transferPending.current = false;
      setSending(false);
    }
  }

  function ask(
    question: string,
    topic = findAvaTopic(question, previousTopic),
  ) {
    if (
      !question.trim() ||
      transferPending.current ||
      session.transferred ||
      session.endedAt
    )
      return;
    setDraft("");
    setRetry(null);
    if (!topic) {
      void forward(question);
      return;
    }
    const turn = { question, topic, at: new Date().toISOString() };
    save({ ...session, turns: [...session.turns, turn].slice(-24) });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    ask(draft.trim());
  }

  return (
    <div className="space-y-3">
      <header className="flex items-center gap-3 rounded-xl border border-chat-support-border bg-chat-support px-3 py-2.5">
        <img
          src={avaAvatar}
          alt=""
          width={42}
          height={42}
          className="size-[42px] rounded-full border object-cover"
        />
        <div>
          <p className="text-sm font-semibold">
            Ava{" "}
            <span className="ml-1 text-xs font-medium text-muted-foreground">
              AI assistant
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            Quick answers about SpeedyEssays
          </p>
        </div>
      </header>
      {session.transferred ? (
        <div className="space-y-2 rounded-lg border bg-muted/35 p-3 text-sm">
          <p>
            I sent your question to Support. You can continue with the team
            there.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" type="button" onClick={onSupport}>
              Open Support
            </Button>
            <Button
              size="sm"
              type="button"
              variant="outline"
              onClick={() => save(emptySession)}
            >
              Start a new Ava chat
            </Button>
          </div>
        </div>
      ) : (
        <>
          {session.turns.length > 0 ? (
            <div
              ref={log}
              role="log"
              aria-label="Ava conversation"
              className="max-h-56 space-y-3 overflow-y-auto rounded-lg border bg-muted/30 p-2.5"
            >
              {session.turns.map((turn, index) => {
                const answer = getAvaAnswer(turn.topic);
                return (
                  <div className="space-y-2 text-sm" key={turn.at + index}>
                    <div className="ml-auto w-fit max-w-[95%] rounded-lg border border-chat-customer-border bg-chat-customer p-2.5">
                      <p className="wrap-anywhere whitespace-pre-wrap">
                        {turn.question}
                      </p>
                      <LocalTime
                        at={turn.at}
                        className="text-xs text-muted-foreground"
                      />
                    </div>
                    <div className="mr-auto max-w-[95%] space-y-1.5 rounded-lg border border-chat-support-border bg-chat-support p-2.5">
                      <p className="text-xs font-semibold">Ava</p>
                      <p>{answer.answer}</p>
                      {answer.link && (
                        <a
                          href={answer.link[1]}
                          className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 dark:text-foreground"
                        >
                          {answer.link[0]}{" "}
                          <ArrowUpRight className="size-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm">
              Hi, I’m Ava. Ask a question or choose one below. I’ll send
              questions that need a person to Support.
            </p>
          )}
          {session.endedAt ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm text-muted-foreground">
                This Ava chat has ended.
              </p>
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() => save(emptySession)}
              >
                Start a new Ava chat
              </Button>
            </div>
          ) : (
            <>
              {session.turns.length === 0 && (
                <div
                  className="flex flex-wrap gap-1.5"
                  aria-label="Suggested questions"
                >
                  {popularAvaTopics.map((topic) => (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto rounded-full px-2.5 py-1.5 text-xs"
                      key={topic}
                      disabled={sending}
                      onClick={() => ask(avaAnswers[topic].question, topic)}
                    >
                      {avaAnswers[topic].question}
                    </Button>
                  ))}
                </div>
              )}
              <select
                aria-label="More questions for Ava"
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value=""
                disabled={sending}
                onChange={(event) => {
                  const topic = event.currentTarget.value as AvaTopic;
                  if (topic) ask(avaAnswers[topic].question, topic);
                }}
              >
                <option value="">Browse more questions</option>
                {avaCategories.map((category) => (
                  <optgroup key={category} label={category}>
                    {avaTopics
                      .filter(
                        (topic) => avaAnswers[topic].category === category,
                      )
                      .map((topic) => (
                        <option value={topic} key={topic}>
                          {avaAnswers[topic].question}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <form className="flex items-end gap-2" onSubmit={submit}>
                <Textarea
                  aria-label="Ask Ava"
                  placeholder="Ask Ava a question"
                  rows={2}
                  className="min-h-14"
                  disabled={sending}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <Button
                  size="icon"
                  type="submit"
                  aria-label="Send question to Ava"
                  disabled={sending || !draft.trim()}
                >
                  <Send />
                </Button>
              </form>
              {sending && (
                <p role="status" className="text-sm text-muted-foreground">
                  Sending your question to Support…
                </p>
              )}
              {retry && (
                <div className="space-y-2">
                  <p role="alert" className="text-sm text-destructive">
                    Ava couldn’t reach Support. Retry to forward your question.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    onClick={() => void forward(retry.question, retry.id)}
                  >
                    Retry transfer
                  </Button>
                </div>
              )}
              {!sending && session.turns.length > 0 && (
                <div className="flex justify-end">
                  <EndChat
                    onEnd={() => {
                      setRetry(null);
                      setDraft("");
                      save({ ...session, endedAt: Date.now() });
                    }}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
