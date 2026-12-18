import { Component, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { debugNuiEvent, fetchNui, useEscapeKey, useNuiEvent } from '@vc/ui';
import { GameContext, playSound, type OnDone } from './games/shared';
import { ResultOverlay } from './Result';
import type { GameId, Start } from './types';
import { GAMES } from '@edition';

type Result = { passed: boolean; reason: string; detail?: string };
type Ui = { locales?: Record<string, string>; scale?: number; position?: 'bottom' | 'center' | 'top' };

const RESULT_MS = 600;
const PLACE = { bottom: 'items-end pb-[14vh]', center: 'items-center', top: 'items-start pt-[14vh]' };

/**
 * Browser preview only (debugNuiEvent does nothing in game): run `npm run dev` in this web folder and open it with
 * ?game=<id>. Each game's preview settings live with it in src/editions.
 */
const previewParam = new URLSearchParams(window.location.search).get('game');
const previewGame = (previewParam && previewParam in GAMES ? previewParam : 'lockpick') as GameId;
const previewSettings = GAMES[previewGame]?.preview;
if (previewSettings) debugNuiEvent<Start>('start', { id: 1, game: previewGame, settings: previewSettings } as Start, 100);

/** The component for a game, or undefined when this edition doesn't ship it. */
function componentOf(game: GameId) {
  return GAMES[game]?.component as ComponentType<{ settings: Start['settings']; onDone: OnDone }> | undefined;
}

/** A game that throws ends as failed instead of leaving the player stuck with focus. */
class GameBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function App() {
  const [run, setRun] = useState<Start | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [locales, setLocales] = useState<Record<string, string>>({});
  const [position, setPosition] = useState<keyof typeof PLACE>('bottom');
  const runRef = useRef<Start | null>(null);
  const resultRef = useRef<Result | null>(null);
  const hideTimer = useRef(0);

  // Tell Lua the page is up (it waits for this before taking focus), and get the strings and layout.
  useEffect(() => {
    let stopped = false;
    let retry = 0;
    const hello = () =>
      fetchNui<Ui>('ready', {}, {})
        .then((ui) => {
          if (stopped || !ui) return;
          setLocales(ui.locales ?? {});
          setPosition(ui.position && ui.position in PLACE ? ui.position : 'bottom');
          document.documentElement.style.setProperty('--scale', String(ui.scale ?? 1));
        })
        .catch(() => {
          if (!stopped) retry = window.setTimeout(hello, 500);
        });
    hello();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
    };
  }, []);

  /** Shows the result for a moment, then hides the game. Focus is already gone by then. */
  const showResult = useCallback((next: Result) => {
    resultRef.current = next;
    setResult(next);
    playSound(next.passed ? 'pass' : 'fail');
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      runRef.current = null;
      resultRef.current = null;
      setRun(null);
      setResult(null);
    }, RESULT_MS);
  }, []);

  useNuiEvent<Start>('start', (data) => {
    // A game this edition doesn't ship fails at once (Lua only starts games it has config for, so this is a mismatch).
    if (!componentOf(data.game)) {
      fetchNui('finish', { id: data.id, passed: false, reason: 'failed' }).catch(() => undefined);
      return;
    }
    window.clearTimeout(hideTimer.current);
    runRef.current = data;
    resultRef.current = null;
    setResult(null);
    setRun(data);
  });
  // Lua ended the game (timeout, interrupted, cancelled): show why.
  useNuiEvent<{ id: number; reason: string }>('stop', (data) => {
    if (runRef.current?.id !== data.id || resultRef.current) return;
    showResult({ passed: false, reason: data.reason });
  });
  useNuiEvent<Record<string, string>>('locales', setLocales);

  const done = useCallback<OnDone>(
    (passed, reason = 'failed', detail) => {
      const current = runRef.current;
      if (!current || resultRef.current) return;
      showResult({ passed, reason, detail });
      fetchNui('finish', { id: current.id, passed, reason }).catch(() => undefined);
    },
    [showResult],
  );
  useEscapeKey(run !== null && result === null, () => done(false, 'cancelled'));

  const Game = run && componentOf(run.game);
  if (!run || !Game) return null;
  const title = locales[`game_${run.game}`] ?? run.game;
  const word = result
    ? result.passed
      ? (locales.result_passed ?? 'Passed')
      : ((result.detail && locales[result.detail]) ?? locales[`reason_${result.reason}`] ?? result.reason)
    : '';
  return (
    <div className={`pointer-events-none fixed inset-0 flex justify-center ${PLACE[position]}`}>
      {result ? (
        <ResultOverlay title={title} word={word} passed={result.passed} />
      ) : (
        <div className="pointer-events-auto">
          <GameContext.Provider value={{ id: run.id, locales }}>
            <GameBoundary key={run.id} onError={() => done(false, 'failed')}>
              <Game key={run.id} settings={{ ...run.settings, title }} onDone={done} />
            </GameBoundary>
          </GameContext.Provider>
        </div>
      )}
    </div>
  );
}
