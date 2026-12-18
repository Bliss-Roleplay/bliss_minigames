// Physical stamped inspection plate shown briefly (600 ms) after any minigame finishes.
// Pass and fail differ by colour, lamp silhouette (circle + check vs. diamond + cross) and hazard trim.
import { Fastener } from './games/shared';

export interface ResultOverlayProps {
  title: string;
  word: string;
  passed: boolean;
}

export function ResultOverlay({ title, word, passed }: ResultOverlayProps) {
  return (
    <div
      className={`relative flex min-w-[18.5rem] max-w-[26rem] items-center gap-3.5 overflow-hidden rounded-[4px] border-2 px-4 py-3 shadow-[0_14px_34px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.22)] ${
        passed
          ? 'animate-[pass-pulse_0.35s_ease-out] border-[#1f2622]'
          : 'animate-[fail-shake_0.3s_ease-in-out] border-[#291b1a]'
      }`}
      style={{
        background:
          'repeating-linear-gradient(90deg, rgba(255,255,255,0.016) 0px, rgba(255,255,255,0.016) 1px, transparent 1px, transparent 3px), linear-gradient(160deg, #5a6067 0%, #41464c 42%, #2f3338 82%, #474c52 100%)',
      }}
    >
      {/* Brushed metal grain */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.1] mix-blend-overlay" aria-hidden="true">
        <filter id="result-plate-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.95 0.35" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#result-plate-grain)" />
      </svg>

      {/* Left edge trim: solid brass bar on pass, diagonal hazard stripe on fail (colour-blind cue) */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-1.5 border-r border-black/60"
        style={
          passed
            ? { background: 'linear-gradient(180deg, #53a66f 0%, #2c6f44 50%, #1c4a2d 100%)' }
            : {
                background:
                  'repeating-linear-gradient(-45deg, #c2392d 0px, #c2392d 5px, #1d1919 5px, #1d1919 10px)',
              }
        }
      />

      {/* Corner mounting fasteners */}
      <div className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 opacity-85">
        <Fastener kind="phillips" angle={34} className="h-2.5 w-2.5" />
      </div>
      <div className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-1 opacity-85">
        <Fastener kind="phillips" angle={108} className="h-2.5 w-2.5" />
      </div>

      {/* Physical recessed indicator lamp: round green + checkmark (pass) vs. diamond red + cross (fail) */}
      <div className="relative ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] border border-black/75 bg-[#15171a] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
        {passed ? (
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#143d22] bg-[radial-gradient(circle_at_35%_30%,#8bf2ab,#2ea855_62%,#145429)] shadow-[0_0_10px_rgba(52,186,96,0.35),inset_0_1px_1px_rgba(255,255,255,0.5)]">
            <svg viewBox="0 0 16 16" className="h-4.5 w-4.5" aria-hidden="true">
              <path
                d="M3.2 8.4 L6.6 11.6 L12.8 4.4"
                fill="none"
                stroke="#072110"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        ) : (
          <span className="flex h-7 w-7 rotate-45 items-center justify-center rounded-[2px] border border-[#4a1410] bg-[radial-gradient(circle_at_35%_30%,#f78a7e,#cf3529_62%,#6e1610)] shadow-[0_0_10px_rgba(214,56,42,0.35),inset_0_1px_1px_rgba(255,255,255,0.45)]">
            <svg viewBox="0 0 16 16" className="h-4 w-4 -rotate-45" aria-hidden="true">
              <path
                d="M4.2 4.2 L11.8 11.8 M11.8 4.2 L4.2 11.8"
                fill="none"
                stroke="#2b0806"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          </span>
        )}
      </div>

      {/* Stamped game header + embossed label-maker tape readout */}
      <div className="relative flex min-w-0 flex-1 flex-col gap-1 pr-4">
        <span className="truncate font-mono text-[0.62rem] font-bold tracking-[0.16em] text-[#17191c] uppercase [text-shadow:0_1px_0_rgba(255,255,255,0.24)]">
          {title}
        </span>
        <div
          className={`flex items-center rounded-[2px] border px-2.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_2px_4px_rgba(0,0,0,0.55)] ${
            passed
              ? 'border-[#122e1b] bg-gradient-to-b from-[#234d31] to-[#173521]'
              : 'border-[#331210] bg-gradient-to-b from-[#5e221e] to-[#3f1613]'
          }`}
        >
          <span className="truncate font-mono text-lg leading-tight font-extrabold tracking-[0.08em] text-[#f2ecdf] uppercase [text-shadow:0_1px_1px_rgba(0,0,0,0.85)]">
            {word}
          </span>
        </div>
      </div>
    </div>
  );
}
