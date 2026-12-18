import { useEffect, useRef } from 'react';

/** True when running in a normal browser (vite dev), not inside the FiveM CEF. */
export const isEnvBrowser = (): boolean => !(window as unknown as { invokeNative?: unknown }).invokeNative;

const resourceName = (): string =>
  (window as unknown as { GetParentResourceName?: () => string }).GetParentResourceName?.() ?? 'nui-dev';

/**
 * POSTs to a RegisterNUICallback handler of this resource (never another one: NUI callback strict mode, the
 * default on FiveM for GTAV Enhanced, refuses cross-resource calls). In the browser, resolves with `mock` instead.
 * A refused (403 Enhanced / 404 Legacy) or missing callback rejects with a readable error instead of a JSON
 * parse error; a callback that answered `cb()` with no body resolves `undefined`.
 */
export async function fetchNui<T = unknown>(event: string, data?: unknown, mock?: T): Promise<T> {
  if (isEnvBrowser()) {
    return mock as T;
  }
  const res = await fetch(`https://${resourceName()}/${event}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(data ?? {}),
  });
  if (!res.ok) throw new Error(`NUI callback '${event}' failed (${res.status} ${res.statusText})`);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

interface NuiMessage<T> {
  action: string;
  data: T;
}

/** Subscribes to SendNUIMessage({ action, data }) for one action. */
export function useNuiEvent<T = unknown>(action: string, handler: (data: T) => void): void {
  const saved = useRef(handler);
  saved.current = handler;

  useEffect(() => {
    const listener = (event: MessageEvent<NuiMessage<T>>) => {
      if (event.data?.action === action) saved.current(event.data.data);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [action]);
}

// Whether this document saw the keydown of the Escape press in progress (shared by every useEscapeKey). A view that
// opens because of that keydown (a menu going back to its parent) must not take the same press's keyup as its own.
let escapeDownSeen = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') escapeDownSeen = true; }, true);
  window.addEventListener('keyup', (e) => { if (e.key === 'Escape') setTimeout(() => { escapeDownSeen = false; }, 0); }, true);
}

/**
 * Calls `onEscape` when Escape is pressed while `active`.
 * CEF does not always give the document keyboard focus when SetNuiFocus is called, and FiveM may swallow
 * the Escape keydown, so the window is focused when activated and both keydown and keyup are handled
 * (once per press: the keyup only counts when no keydown of that press reached the document).
 */
export function useEscapeKey(active: boolean, onEscape: () => void): void {
  const saved = useRef(onEscape);
  saved.current = onEscape;

  useEffect(() => {
    if (!active) return;
    window.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.type === 'keydown') saved.current();
      else if (!escapeDownSeen) saved.current();   // keydown never arrived
    };
    window.addEventListener('keydown', handler);
    window.addEventListener('keyup', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('keyup', handler);
    };
  }, [active]);
}

/** Dispatches a fake NUI message (browser development only). */
export function debugNuiEvent<T>(action: string, data: T, delay = 0): void {
  if (!isEnvBrowser()) return;
  setTimeout(() => window.dispatchEvent(new MessageEvent('message', { data: { action, data } })), delay);
}

/** Lua encodes an empty table as {} rather than []. Use this on every list that comes from Lua. */
export const asArray = <T>(value: T[] | Record<string, never> | null | undefined): T[] => (Array.isArray(value) ? value : []);
