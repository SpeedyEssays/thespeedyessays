import { useCallback, useEffect, useRef, useState } from "react";
import {
  readChatTyping,
  updateChatTyping,
  type ChatTypingTarget,
} from "./chat.functions";
import { useInboxData } from "./use-inbox-data";

const typingPollMs = 2500;
const typingHeartbeatMs = 2000;

type Composer = {
  id: string;
  lastPulse: number;
  pending?: Promise<void>;
};

export function useChatTyping(
  target: ChatTypingTarget | undefined,
  visible: boolean,
) {
  const scope = target?.scope;
  const id = target?.id;
  const composer = useRef<Composer | null>(null);
  const [expiredAt, setExpiredAt] = useState(0);

  const load = useCallback(async () => {
    if (!scope || !id) return null;
    const remaining = await readChatTyping({ data: { scope, id } });
    return { scope, id, until: remaining > 0 ? Date.now() + remaining : 0 };
  }, [scope, id]);
  const { data, error } = useInboxData(
    load,
    typingPollMs,
    Boolean(target) && visible,
  );
  const until = data?.until ?? 0;

  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(
      () => setExpiredAt(until),
      Math.max(0, until - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [until]);

  const noteTyping = useCallback(
    (active: boolean) => {
      if (!scope || !id) return;
      const current = composer.current;
      if (!active) {
        if (!current) return;
        composer.current = null;
        void Promise.resolve(current.pending)
          .then(() =>
            updateChatTyping({
              data: { scope, id, composerId: current.id, active: false },
            }),
          )
          .catch(() => {});
        return;
      }

      const now = Date.now();
      if (
        current &&
        (current.pending || now - current.lastPulse < typingHeartbeatMs)
      )
        return;
      const sender: Composer = current ?? {
        id: crypto.randomUUID(),
        lastPulse: now,
      };
      sender.lastPulse = now;
      composer.current = sender;
      sender.pending = updateChatTyping({
        data: { scope, id, composerId: sender.id, active: true },
      })
        .catch(() => {})
        .finally(() => {
          sender.pending = undefined;
        });
    },
    [scope, id],
  );

  useEffect(() => () => noteTyping(false), [noteTyping]);

  return {
    noteTyping,
    peerTyping: Boolean(
      target &&
      visible &&
      !error &&
      data?.scope === scope &&
      data?.id === id &&
      until > expiredAt,
    ),
  };
}
