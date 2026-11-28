import { useSyncExternalStore } from "react";
import { formatMessageAge } from "./portal-time";

function subscribeClock(onChange: () => void, interval: number) {
  const timer = window.setInterval(() => {
    if (!document.hidden) onChange();
  }, interval);
  window.addEventListener("focus", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

function subscribeOrderClock(onChange: () => void) {
  return subscribeClock(onChange, 5_000);
}

export function useOrderClock() {
  return useSyncExternalStore(subscribeOrderClock, readClock, serverClock);
}

function readClock() {
  return Math.floor(Date.now() / 1_000) * 1_000;
}

function serverClock() {
  return null;
}

const messageListeners = new Set<() => void>();
let stopMessageClock: (() => void) | undefined;

function subscribeMessageClock(onChange: () => void) {
  messageListeners.add(onChange);
  stopMessageClock ??= subscribeClock(() => {
    for (const listener of messageListeners) listener();
  }, 1_000);
  return () => {
    messageListeners.delete(onChange);
    if (messageListeners.size === 0) {
      stopMessageClock?.();
      stopMessageClock = undefined;
    }
  };
}

export function useMessageAge(at: string) {
  const sentAt = Date.parse(at);
  return useSyncExternalStore(
    subscribeMessageClock,
    () => formatMessageAge(sentAt, Date.now()),
    serverClock,
  );
}
