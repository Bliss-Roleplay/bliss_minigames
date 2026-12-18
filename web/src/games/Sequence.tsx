// Key sequence: press the shown keys in order before time runs out. One wrong key fails.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Fastener, Shell, formatClock, letterOf, playSound, useFrame, useOnce, useReport, useText, type OnDone } from './shared';

export interface SequenceSettings {
  title?: string;
  length: number;
  timeMs: number;
  keys: string[];
}

function formatTenths(remainingMs: number): string {
  if (remainingMs >= 60000) return formatClock(remainingMs);
  const clamped = Math.max(0, remainingMs) / 1000;
  return `${clamped.toFixed(1).padStart(4, '0')}s`;
}

export function Sequence({ settings, onDone }: { settings: SequenceSettings; onDone: OnDone }) {
  const finish = useOnce(onDone);
  const text = useText();
  const keys = useMemo(() => {
    const pool = settings.keys.length > 0 ? settings.keys : ['W', 'A', 'S', 'D'];
    return Array.from({ length: settings.length }, () => pool[Math.floor(Math.random() * pool.length)].toUpperCase());
  }, [settings]);

  const endAt = useRef(performance.now() + settings.timeMs);
  const indexRef = useRef(0);
  const lastReportAt = useRef(0);

  const [index, setIndex] = useState(0);
  const [wrongIndex, setWrongIndex] = useState<number | null>(null);
  const [leftMs, setLeftMs] = useState(settings.timeMs);

  const timerFillRef = useRef<HTMLDivElement>(null);
  const clockDisplayRef = useRef<HTMLSpanElement>(null);

  useReport(index, settings.length, leftMs);

  useFrame((now) => {
    const remaining = endAt.current - now;
    if (remaining <= 0) return finish(false, 'timeout');

    const pct = Math.max(0, Math.min(100, (remaining / settings.timeMs) * 100));
    const urgent = pct < 25;

    if (timerFillRef.current) {
      timerFillRef.current.style.width = `${pct.toFixed(2)}%`;
      timerFillRef.current.style.background = urgent
        ? 'linear-gradient(90deg, #7a1c17 0%, #de4738 100%)'
        : 'linear-gradient(90deg, #8a5a18 0%, #e6a83a 100%)';
    }
    if (clockDisplayRef.current) {
      clockDisplayRef.current.textContent = formatTenths(remaining);
      clockDisplayRef.current.style.color = urgent ? '#ee5a4b' : '#f0b854';
    }

    // Throttle spectator report state to ~4 Hz (zero per-frame React renders).
    if (now - lastReportAt.current >= 250) {
      lastReportAt.current = now;
      setLeftMs(remaining);
    }
  });

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const letter = letterOf(event);
      if (!letter) return;
      if (letter !== keys[indexRef.current]) {
        setWrongIndex(indexRef.current);
        playSound('miss');
        return finish(false, 'failed', 'fail_wrong_key');
      }
      indexRef.current += 1;
      if (indexRef.current >= keys.length) return finish(true);
      playSound('hit');
      setIndex(indexRef.current);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [keys, finish]);

  const stampTitle = `${text('sequence_stamp', 'OVR-KEY // SEQ BANK')} · ${(settings.title ?? text('game_sequence', 'Sequence')).toUpperCase()}`;
  const compact = keys.length > 7;

  return (
    <Shell hint={text('hint_sequence', 'Press the keys in order')}>
      {/* Industrial powder-coated cast-aluminum mechanical switchboard deck */}
      <div
        className="relative w-full overflow-hidden rounded-[5px] border-2 border-[#15171a] p-3 shadow-[0_16px_38px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{
          background:
            'radial-gradient(circle at 22% 14%, rgba(255,255,255,0.05), transparent 52%), linear-gradient(162deg, #35393e 0%, #26292d 48%, #1a1c1f 100%)',
        }}
      >
        {/* Subtle cast-metal grain */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.09] mix-blend-overlay" aria-hidden="true">
          <filter id="sequence-deck-grain">
            <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#sequence-deck-grain)" />
        </svg>

        {/* Top header bar: fasteners + stamped plate + smoked-glass countdown window */}
        <div className="relative mb-2.5 flex items-center justify-between border-b border-black/60 pb-2 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center gap-2">
            <Fastener kind="hex" />
            <span className="font-mono text-[0.65rem] font-bold tracking-[0.12em] text-stone-300/80 [text-shadow:0_1px_0_rgba(0,0,0,0.85)]">
              {stampTitle}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Recessed smoked-glass digital timer display */}
            <div className="relative overflow-hidden rounded-[3px] border border-black/85 bg-[#0e100d] px-2 py-0.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)]">
              <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(160deg,rgba(255,255,255,0.08)_0%,transparent_45%)]" />
              <span
                ref={clockDisplayRef}
                className="relative font-mono text-xs font-extrabold tracking-[0.1em] text-[#f0b854] tabular-nums"
              >
                {formatTenths(settings.timeMs)}
              </span>
            </div>
            <Fastener kind="hex" />
          </div>
        </div>

        {/* Recessed switch-plate bay holding worn sculptural PBT mechanical keycaps */}
        <div className="relative rounded-[4px] border border-black/80 bg-[#131518] px-2.5 py-3 shadow-[inset_0_3px_10px_rgba(0,0,0,0.92)]">
          <div className={`flex flex-wrap items-end justify-center ${compact ? 'gap-1.5' : 'gap-2'}`}>
            {keys.map((keyChar, i) => {
              const isDone = i < index;
              const isWrong = wrongIndex === i;
              const isNext = i === index && !isWrong;

              return (
                <div key={i} className="flex flex-col items-center gap-1.5">
                  {/* Recessed status LED + colour-blind shape indicator above each switch */}
                  <div className="flex h-5 flex-col items-center justify-end">
                    {isNext && (
                      <svg viewBox="0 0 10 6" className="mb-0.5 h-1.5 w-2.5" aria-hidden="true">
                        <polygon points="5,6 0.8,0.5 9.2,0.5" fill="#f0b649" />
                      </svg>
                    )}
                    {isDone ? (
                      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#143d22] bg-[radial-gradient(circle_at_35%_30%,#86f0a7,#2ba652_65%,#145429)] shadow-[0_0_6px_rgba(43,166,82,0.45)]">
                        <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden="true">
                          <path
                            d="M2.2 6.3 L4.8 8.8 L9.8 3.2"
                            fill="none"
                            stroke="#072110"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    ) : isWrong ? (
                      <span className="flex h-3.5 w-3.5 rotate-45 items-center justify-center rounded-[1.5px] border border-[#4a1410] bg-[radial-gradient(circle_at_35%_30%,#f58a7e,#cf3529_65%,#6e1610)]">
                        <svg viewBox="0 0 12 12" className="h-2 w-2 -rotate-45" aria-hidden="true">
                          <path d="M3 3 L9 9 M9 3 L3 9" fill="none" stroke="#2b0806" strokeWidth="2.2" strokeLinecap="round" />
                        </svg>
                      </span>
                    ) : isNext ? (
                      <span className="h-2.5 w-2.5 rounded-full border border-[#593a0c] bg-[radial-gradient(circle_at_35%_30%,#ffe49e,#e59c24_68%,#804e08)] shadow-[0_0_7px_rgba(240,174,56,0.75)]" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full border border-black/85 bg-[#1e2126] shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]" />
                    )}
                  </div>

                  {/* Keyswitch socket well + physical sculpted PBT keycap */}
                  <div
                    className={`relative rounded-[5px] p-[2px] ${compact ? 'h-12 w-11' : 'h-[3.25rem] w-[3.05rem]'} ${
                      isNext
                        ? 'bg-[#2a2114] shadow-[0_0_10px_rgba(235,168,52,0.28),inset_0_1px_3px_rgba(0,0,0,0.9)]'
                        : 'bg-[#0b0c0e] shadow-[inset_0_2px_4px_rgba(0,0,0,0.95)]'
                    }`}
                  >
                    {/* Backlight bleed around the active switch collar */}
                    {isNext && (
                      <span className="pointer-events-none absolute inset-0 rounded-[4px] ring-1 ring-[#e8a93e]/65" />
                    )}

                    {/* Physical 3D PBT keycap body (depresses into switch well once hit) */}
                    <div
                      className={`relative flex h-full w-full flex-col rounded-[4px] border transition-transform duration-75 select-none ${
                        isDone
                          ? 'translate-y-[3px] border-[#1c231f] bg-[#1e2521] pb-[2px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]'
                          : isWrong
                            ? 'translate-y-[2px] border-[#4f1d18] bg-[#4a1c18] pb-[2px]'
                            : isNext
                              ? 'border-[#6b532d] bg-gradient-to-b from-[#4d4537] to-[#2c271f] pb-[5px] shadow-[0_2px_4px_rgba(0,0,0,0.75)]'
                              : 'border-[#33363b] bg-gradient-to-b from-[#45494f] to-[#282b30] pb-[5px] shadow-[0_2px_4px_rgba(0,0,0,0.75)]'
                      }`}
                    >
                      {/* Concave sculpted top dish with subtle worn finger-oil shine */}
                      <div
                        className={`relative flex flex-1 items-center justify-center overflow-hidden rounded-[3px] border ${
                          isDone
                            ? 'border-[#25332a] bg-gradient-to-b from-[#202923] to-[#1a221d]'
                            : isNext
                              ? 'border-[#8a6c39]/80 bg-gradient-to-b from-[#544a39] via-[#453d2f] to-[#383126]'
                              : 'border-white/10 bg-gradient-to-b from-[#54585f] via-[#474b52] to-[#3b3f45]'
                        }`}
                      >
                        {/* Subtle worn finger-shine oval on key face */}
                        <span
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background: isNext
                              ? 'radial-gradient(ellipse 68% 58% at 50% 42%, rgba(255,222,150,0.22), transparent 72%)'
                              : 'radial-gradient(ellipse 62% 52% at 48% 44%, rgba(255,255,255,0.1), transparent 70%)',
                          }}
                        />

                        {/* Doubleshot molded keycap legend */}
                        <span
                          className={`relative font-mono font-extrabold ${compact ? 'text-base' : 'text-lg'} ${
                            isDone
                              ? 'text-[#5ea372]/75'
                              : isWrong
                                ? 'text-[#f29b91]'
                                : isNext
                                  ? 'text-[#ffe6ad] [text-shadow:0_0_8px_rgba(245,184,65,0.65)]'
                                  : 'text-[#e3ded3] [text-shadow:0_-1px_0_rgba(0,0,0,0.6)]'
                          }`}
                        >
                          {keyChar}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom strip: recessed segmented countdown meter + step count + fasteners */}
        <div className="relative mt-2.5 flex items-center gap-2.5">
          <Fastener kind="hex" />
          <span className="font-mono text-[0.58rem] font-bold tracking-[0.1em] text-stone-400">
            {text('sequence_step', 'STEP')} <span className="text-stone-200">{Math.min(keys.length, index + 1)}/{keys.length}</span>
          </span>
          <div className="relative h-2.5 flex-1 overflow-hidden rounded-[2px] border border-black/80 bg-[#0f1114] shadow-[inset_0_1px_3px_rgba(0,0,0,0.95)]">
            <div
              ref={timerFillRef}
              className="h-full"
              style={{ width: '100%', background: 'linear-gradient(90deg, #8a5a18 0%, #e6a83a 100%)' }}
            />
            <div className="pointer-events-none absolute inset-0 flex justify-evenly">
              {Array.from({ length: 7 }, (_, i) => (
                <span key={i} className="h-full w-px bg-black/55" />
              ))}
            </div>
          </div>
          <Fastener kind="hex" />
        </div>
      </div>
    </Shell>
  );
}
