import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import { fetchNui } from '@vc/ui';

/** Why a game ended without a pass, as the game reports it (Lua adds the rest). */
export type FailReason = 'failed' | 'timeout' | 'cancelled';
/** Called once when the game ends. `detail` is a locale key for the result line ("Pick broke"). */
export type OnDone = (passed: boolean, reason?: FailReason, detail?: string) => void;

export type SoundName = 'pinSet' | 'hit' | 'miss' | 'pass' | 'fail' | 'spark' | 'connect' | 'burn';
export function playSound(name: SoundName) {
  fetchNui('sound', { name }).catch(() => undefined);
}

/** The running game's id (echoed to Lua) and the locale strings. */
export const GameContext = createContext<{ id: number; locales: Record<string, string> }>({ id: 0, locales: {} });

/** Locale string by key, with {name} placeholders filled in. */
export function useText() {
  const { locales } = useContext(GameContext);
  return useCallback(
    (key: string, fallback: string, values?: Record<string, string | number>) =>
      (locales[key] ?? fallback).replace(/\{(\w+)\}/g, (match, name: string) => (values && name in values ? String(values[name]) : match)),
    [locales],
  );
}

/** A line of text where [X] is drawn as a key cap. */
export function KeyText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[[^\]]+\])/).map((part, index) =>
        part.startsWith('[') && part.endsWith(']') ? <Key key={index}>{part.slice(1, -1)}</Key> : <span key={index}>{part}</span>,
      )}
    </>
  );
}

/**
 * Progress of the running game (stages done of total, time left), sent to Lua at most every 250 ms and on every
 * stage change. Lua passes it on as the local event bliss_minigames:progress (bliss_screens mirrors it on a screen).
 */
export function useReport(done: number, total: number, leftMs?: number) {
  const { id } = useContext(GameContext);
  const last = useRef({ at: 0, done: -1 });
  useEffect(() => {
    const now = performance.now();
    if (done === last.current.done && now - last.current.at < 250) return;
    last.current = { at: now, done };
    fetchNui('progress', { id, done, total, leftMs: leftMs === undefined ? undefined : Math.max(0, Math.round(leftMs)) }).catch(() => undefined);
  }, [id, done, total, leftMs]);
}

/** Every game: the hardware, and under it one line with its controls and how to give up. */
export function Shell({ hint, children }: { hint: ReactNode; children: ReactNode }) {
  const text = useText();
  return (
    <div className="flex w-[28.75rem] flex-col items-center gap-2.5">
      {children}
      <p className="flex max-w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-[3px] border border-white/[0.06] bg-[rgba(14,15,17,0.86)] px-2.5 py-1.5 text-[0.6875rem] leading-none text-stone-300 shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
        <span className="flex items-center gap-1 whitespace-nowrap">{hint}</span>
        <span className="h-3 w-px bg-white/15" aria-hidden="true" />
        <span className="flex items-center gap-1 whitespace-nowrap text-stone-400">
          <KeyText text={text('give_up', '[Esc] give up')} />
        </span>
      </p>
    </div>
  );
}

/** Formats remaining milliseconds as MM:SS for diegetic displays. */
export function formatClock(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Small machined Phillips or hex fastener used on physical housings. */
export function Fastener({ kind = 'phillips', angle = 28, className = '' }: { kind?: 'phillips' | 'hex'; angle?: number; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 shrink-0 ${className}`} aria-hidden="true">
      <defs>
        <radialGradient id="fastener-metal" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#9aa0a6" />
          <stop offset="55%" stopColor="#52565c" />
          <stop offset="100%" stopColor="#26282c" />
        </radialGradient>
      </defs>
      <circle cx="10" cy="10" r="9" fill="#141518" />
      <circle cx="10" cy="10" r="7.4" fill="url(#fastener-metal)" stroke="#202226" strokeWidth="0.8" />
      {kind === 'hex' ? (
        <polygon points="10,5.2 14.2,7.6 14.2,12.4 10,14.8 5.8,12.4 5.8,7.6" fill="#2b2e33" stroke="#7c828a" strokeWidth="0.6" />
      ) : (
        <g transform={`rotate(${angle} 10 10)`}>
          <rect x="4.6" y="9.1" width="10.8" height="1.8" rx="0.6" fill="#1c1e21" />
          <rect x="9.1" y="4.6" width="1.8" height="10.8" rx="0.6" fill="#1c1e21" />
        </g>
      )}
    </svg>
  );
}

/** A small physical key cap, as in the hint line. */
export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-[3px] border border-[#55595f] border-b-[#1b1c1f] bg-gradient-to-b from-[#3b3e43] to-[#27292d] px-1 font-mono text-[0.625rem] font-bold leading-none text-[#ece6d6] shadow-[0_1px_0_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.1)]">
      {children}
    </kbd>
  );
}

/**
 * requestAnimationFrame loop with the time now and the seconds since the last frame (at most 0.1, so a hitch
 * never jumps the game ahead); stops on unmount. Positions are worked out from `now`, not added up per frame.
 */
export function useFrame(tick: (now: number, dt: number) => void) {
  const saved = useRef(tick);
  saved.current = tick;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      saved.current(now, Math.min(0.1, Math.max(0, (now - last) / 1000)));
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

/** Calls onDone once, however many frames or keys report the end. */
export function useOnce(onDone: OnDone): OnDone {
  const fired = useRef(false);
  const saved = useRef(onDone);
  saved.current = onDone;
  return useCallback((passed, reason, detail) => {
    if (fired.current) return;
    fired.current = true;
    saved.current(passed, reason, detail);
  }, []);
}

export const isAction = (e: KeyboardEvent) => e.code === 'Space' || e.code === 'KeyE' || e.key.toLowerCase() === 'e';

/** The letter or digit pressed, upper case; on non-Latin layouts by key position (like ox_lib). Null for other keys. */
export function letterOf(e: KeyboardEvent): string | null {
  if (e.key.length !== 1) return null;   // Shift, Ctrl, Tab, arrows...
  if (/^[a-z0-9]$/i.test(e.key)) return e.key.toUpperCase();
  if (e.key.charCodeAt(0) >= 880) {
    if (e.code.startsWith('Key') && e.code.length === 4) return e.code.charAt(3);
    if (e.code.startsWith('Digit') && e.code.length === 6) return e.code.charAt(5);
  }
  return null;
}

/** Most a canvas backing store is allowed to grow past its drawing units, so a huge UI scale can't allocate a huge bitmap. */
const MAX_CANVAS_OVERSAMPLE = 4;

/**
 * A canvas game's 2D context, its backing store sized to the canvas on screen (the UI scales with the screen and
 * Config.Scale), with the game's own drawing units (width x height) mapped onto it. Call it at the start of every
 * draw: it only reallocates when the on-screen size changed. Null when the canvas can't draw.
 *
 * The size is the layout size (clientWidth/Height), not getBoundingClientRect, so the result animations that scale
 * the panel with CSS transforms don't reallocate the bitmap every frame. The canvas must get its size from CSS.
 */
export function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const ratio = window.devicePixelRatio || 1;
  const pixelW = Math.min(width * MAX_CANVAS_OVERSAMPLE, Math.max(1, Math.round(canvas.clientWidth * ratio)));
  const pixelH = Math.min(height * MAX_CANVAS_OVERSAMPLE, Math.max(1, Math.round(canvas.clientHeight * ratio)));
  if (canvas.width !== pixelW || canvas.height !== pixelH) {
    canvas.width = pixelW;
    canvas.height = pixelH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(pixelW / width, 0, 0, pixelH / height, 0, 0);
  return ctx;
}
