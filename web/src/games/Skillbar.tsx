// Skill bar: a needle sweeps the bar; press E / Space while it is inside the zone. The zone moves every round,
// the needle starts again from the left and gets faster. The needle position comes from the time since the round
// started, and a press is judged at the moment of the key event, so the frame rate never changes the result.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Fastener, KeyText, Shell, isAction, playSound, useFrame, useOnce, useReport, useText, type OnDone } from './shared';

export interface SkillbarSettings {
  title?: string;
  rounds: number;
  /** Zone width, % of the bar. */
  zone: number;
  /** Bar widths per second in the first round. */
  speed: number;
  /** Extra speed per round hit (0.12 = 12 % faster). */
  speedRamp: number;
  /** Misses allowed before failing. */
  misses: number;
  /** % of the bar before the zone can start (fixed by Lua). */
  zoneMin: number;
}

const FLASH_MS = 250;
const SCALE_LEFT = 22;
const SCALE_RIGHT = 398;
const SCALE_SPAN = SCALE_RIGHT - SCALE_LEFT;

function percentToX(pct: number): number {
  return SCALE_LEFT + (Math.max(0, Math.min(100, pct)) / 100) * SCALE_SPAN;
}

export function Skillbar({ settings, onDone }: { settings: SkillbarSettings; onDone: OnDone }) {
  const finish = useOnce(onDone);
  const text = useText();
  const newZone = () => settings.zoneMin + Math.random() * Math.max(0, 100 - settings.zoneMin - settings.zone);

  const initialZone = useMemo(() => newZone(), [settings.zoneMin, settings.zone]);
  const stateRef = useRef({
    zone: initialZone,
    round: 0,
    misses: 0,
    roundStart: performance.now(),
    flash: '' as '' | 'hit' | 'miss',
    flashUntil: 0,
  });

  const [zone, setZone] = useState(initialZone);
  const [round, setRound] = useState(0);
  const [misses, setMisses] = useState(0);

  const housingRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<SVGGElement>(null);
  const shadowRef = useRef<SVGLineElement>(null);
  const flashTintRef = useRef<SVGRectElement>(null);
  const statusLampRef = useRef<HTMLSpanElement>(null);

  useReport(round, settings.rounds);

  // Precomputed linear scale graduation ticks (0..100 in 2.5% increments).
  const ticks = useMemo(
    () =>
      Array.from({ length: 41 }, (_, i) => {
        const value = i * 2.5;
        const major = i % 4 === 0;
        const mid = i % 2 === 0 && !major;
        const posX = percentToX(value);
        const label = value % 20 === 0 ? String(value) : null;
        return { value, major, mid, posX, label };
      }),
    [],
  );

  /** Needle position (% of the bar) at a time: bounces between the ends. */
  const positionAt = (time: number) => {
    const state = stateRef.current;
    const speed = settings.speed * (1 + state.round * settings.speedRamp) * 100;
    const travel = ((Math.max(0, time - state.roundStart) / 1000) * speed) % 200;
    return travel <= 100 ? travel : 200 - travel;
  };

  useFrame((now) => {
    const state = stateRef.current;
    const pos = positionAt(now);
    const needleX = percentToX(pos);

    if (needleRef.current) {
      needleRef.current.setAttribute('transform', `translate(${needleX.toFixed(2)} 0)`);
    }
    if (shadowRef.current) {
      shadowRef.current.setAttribute('x1', (needleX + 2.4).toFixed(2));
      shadowRef.current.setAttribute('x2', (needleX + 2.4).toFixed(2));
    }

    const activeFlash = now < state.flashUntil ? state.flash : '';
    const flashRatio = activeFlash ? Math.max(0, (state.flashUntil - now) / FLASH_MS) : 0;

    if (flashTintRef.current) {
      if (activeFlash === 'hit') {
        flashTintRef.current.setAttribute('fill', '#2da35c');
        flashTintRef.current.setAttribute('opacity', (flashRatio * 0.24).toFixed(3));
      } else if (activeFlash === 'miss') {
        flashTintRef.current.setAttribute('fill', '#cf362b');
        flashTintRef.current.setAttribute('opacity', (flashRatio * 0.28).toFixed(3));
      } else {
        flashTintRef.current.setAttribute('opacity', '0');
      }
    }

    if (statusLampRef.current) {
      if (activeFlash === 'hit') {
        statusLampRef.current.style.backgroundColor = '#46c770';
        statusLampRef.current.style.boxShadow = '0 0 8px rgba(70,199,112,0.75)';
      } else if (activeFlash === 'miss') {
        statusLampRef.current.style.backgroundColor = '#e04235';
        statusLampRef.current.style.boxShadow = '0 0 8px rgba(224,66,53,0.75)';
      } else {
        statusLampRef.current.style.backgroundColor = '#282c2b';
        statusLampRef.current.style.boxShadow = 'inset 0 1px 2px rgba(0,0,0,0.85)';
      }
    }

    if (housingRef.current) {
      if (activeFlash === 'miss') {
        const kick = Math.sin(flashRatio * Math.PI * 3) * 3.5 * flashRatio;
        housingRef.current.style.transform = `translate3d(${kick.toFixed(2)}px, 0, 0)`;
      } else {
        housingRef.current.style.transform = 'translate3d(0, 0, 0)';
      }
    }
  });

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (!isAction(event) || event.repeat) return;
      const state = stateRef.current;
      const pos = positionAt(event.timeStamp);
      const hit = pos >= state.zone && pos <= state.zone + settings.zone;
      state.flash = hit ? 'hit' : 'miss';
      state.flashUntil = event.timeStamp + FLASH_MS;
      if (hit) {
        state.round += 1;
        if (state.round >= settings.rounds) return finish(true);
        playSound('hit');
        state.zone = newZone();
        state.roundStart = event.timeStamp;
        setRound(state.round);
        setZone(state.zone);
      } else {
        state.misses += 1;
        if (state.misses > settings.misses) return finish(false, 'failed', 'fail_missed');
        playSound('miss');
        setMisses(state.misses);
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [settings, finish]);

  const zoneX = percentToX(zone);
  const zoneW = (settings.zone / 100) * SCALE_SPAN;
  const zoneMidX = zoneX + zoneW / 2;
  const stampLabel = `${text('skillbar_stamp', 'CAL-80 // SYNC METER')} · ${(settings.title ?? text('game_skillbar', 'Timing')).toUpperCase()}`;

  return (
    <Shell hint={<KeyText text={text('hint_skillbar', 'Press [E] in the zone')} />}>
      {/* Vintage brushed-steel linear test meter / radio tuning dial housing */}
      <div
        ref={housingRef}
        className="relative w-full overflow-hidden rounded-[5px] border-2 border-[#191b1e] p-3 shadow-[0_16px_36px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.2)]"
        style={{
          background:
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.016) 0px, rgba(255,255,255,0.016) 1px, transparent 1px, transparent 3px), linear-gradient(158deg, #52575e 0%, #3d4147 40%, #2d3035 78%, #43484f 100%)',
        }}
      >
        {/* Subtle brushed metal texture */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.1] mix-blend-overlay" aria-hidden="true">
          <filter id="skillbar-metal-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.9 0.35" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#skillbar-metal-grain)" />
        </svg>

        {/* Top faceplate strip: fasteners, stamped model designation, pulse status lamp */}
        <div className="relative mb-2.5 flex items-center justify-between border-b border-black/55 pb-1.5 shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)]">
          <div className="flex items-center gap-2">
            <Fastener kind="phillips" angle={16} />
            <span className="font-mono text-[0.65rem] font-bold tracking-[0.12em] text-[#17191c] [text-shadow:0_1px_0_rgba(255,255,255,0.22)]">
              {stampLabel}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              ref={statusLampRef}
              className="h-2.5 w-2.5 rounded-full border border-black/80 bg-[#282c2b] shadow-[inset_0_1px_2px_rgba(0,0,0,0.85)]"
            />
            <Fastener kind="phillips" angle={72} />
          </div>
        </div>

        {/* Recessed glass-covered linear tuning dial */}
        <div className="relative overflow-hidden rounded-[4px] border-2 border-[#121416] bg-[#141618] p-1 shadow-[inset_0_3px_10px_rgba(0,0,0,0.92),0_1px_0_rgba(255,255,255,0.12)]">
          <svg viewBox="0 0 420 92" className="block h-[5.75rem] w-full select-none" aria-hidden="true">
            <defs>
              <linearGradient id="meter-dial-face" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#d8ceb5" />
                <stop offset="22%" stopColor="#efe8d5" />
                <stop offset="78%" stopColor="#e2d8bf" />
                <stop offset="100%" stopColor="#bfb296" />
              </linearGradient>
              <linearGradient id="meter-vignette" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(22,18,12,0.34)" />
                <stop offset="7%" stopColor="rgba(22,18,12,0)" />
                <stop offset="93%" stopColor="rgba(22,18,12,0)" />
                <stop offset="100%" stopColor="rgba(22,18,12,0.34)" />
              </linearGradient>
              <pattern id="meter-zone-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="#2c7a4b" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="#1e5735" strokeWidth="1.6" />
              </pattern>
              <linearGradient id="meter-rail" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#141618" />
                <stop offset="50%" stopColor="#2c3035" />
                <stop offset="100%" stopColor="#0f1012" />
              </linearGradient>
            </defs>

            {/* Warm enamel printed scale plate */}
            <rect x="2" y="2" width="416" height="88" rx="2.5" fill="url(#meter-dial-face)" stroke="#29261f" strokeWidth="1.5" />
            <rect x="2" y="2" width="416" height="88" rx="2.5" fill="url(#meter-vignette)" />

            {/* Subtle horizontal datum rules */}
            <line x1={SCALE_LEFT} y1="25" x2={SCALE_RIGHT} y2="25" stroke="#2c2820" strokeWidth="1.1" opacity="0.6" />
            <line x1={SCALE_LEFT} y1="62" x2={SCALE_RIGHT} y2="62" stroke="#2c2820" strokeWidth="1.2" opacity="0.7" />

            {/* Painted target zone (hatched enamel green + crisp boundary brackets & chevrons for colour-blind safety) */}
            <g>
              <rect
                x={zoneX}
                y="25"
                width={zoneW}
                height="37"
                fill="url(#meter-zone-hatch)"
                opacity="0.92"
              />
              <line x1={zoneX} y1="23" x2={zoneX} y2="64" stroke="#142b1c" strokeWidth="1.8" />
              <line x1={zoneX + zoneW} y1="23" x2={zoneX + zoneW} y2="64" stroke="#142b1c" strokeWidth="1.8" />
              {/* Top & bottom target alignment chevrons */}
              <polygon points={`${zoneMidX},25 ${zoneMidX - 4.2},18 ${zoneMidX + 4.2},18`} fill="#1c4a2e" />
              <polygon points={`${zoneMidX},62 ${zoneMidX - 4.2},69 ${zoneMidX + 4.2},69`} fill="#1c4a2e" />
            </g>

            {/* Graduated printed calibration ticks & vintage numerals */}
            {ticks.map((tick) => {
              const topY = tick.major ? 27 : tick.mid ? 32 : 36;
              const botY = tick.major ? 60 : tick.mid ? 56 : 53;
              return (
                <g key={tick.value}>
                  <line
                    x1={tick.posX}
                    y1={topY}
                    x2={tick.posX}
                    y2={botY}
                    stroke="#1e1b16"
                    strokeWidth={tick.major ? 1.5 : 0.85}
                    opacity={tick.major ? 0.85 : 0.55}
                  />
                  {tick.label !== null && (
                    <text
                      x={tick.posX}
                      y="13.5"
                      textAnchor="middle"
                      fontSize="8.2"
                      fontFamily="monospace"
                      fontWeight="700"
                      fill="#2b261e"
                    >
                      {tick.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Lower machined brass-and-steel guide rail slot */}
            <rect x={SCALE_LEFT - 4} y="73" width={SCALE_SPAN + 8} height="8" rx="3" fill="url(#meter-rail)" stroke="#3b362d" strokeWidth="0.8" />

            {/* Hit / miss transient backlit tint */}
            <rect ref={flashTintRef} x="2" y="2" width="416" height="88" rx="2.5" fill="#2da35c" opacity="0" />

            {/* Needle drop shadow cast onto scale plate */}
            <line
              ref={shadowRef}
              x1={SCALE_LEFT + 2.4}
              y1="14"
              x2={SCALE_LEFT + 2.4}
              y2="74"
              stroke="rgba(0,0,0,0.28)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />

            {/* Sweeping steel needle & brass guide carriage (moved via ref at 60 fps) */}
            <g ref={needleRef} transform={`translate(${SCALE_LEFT} 0)`}>
              {/* Tapered needle body */}
              <polygon points="-1.8,73 1.8,73 0.9,22 -0.9,22" fill="#18191b" />
              {/* Painted vermilion high-contrast pointer tip */}
              <polygon points="-1.2,24 1.2,24 0,11" fill="#c93622" />
              {/* Center hairline rib */}
              <line x1="0" y1="24" x2="0" y2="70" stroke="rgba(255,255,255,0.2)" strokeWidth="0.6" />
              {/* Machined brass sliding carriage on the lower rail */}
              <rect x="-5.5" y="70" width="11" height="13" rx="2" fill="#b5944c" stroke="#1e1a12" strokeWidth="1.1" />
              <line x1="-2.5" y1="73" x2="-2.5" y2="80" stroke="#5c481e" strokeWidth="1" />
              <line x1="2.5" y1="73" x2="2.5" y2="80" stroke="#5c481e" strokeWidth="1" />
            </g>

            {/* Glass cover bevel glare */}
            <path d="M 8 10 L 412 10 L 412 22 L 8 30 Z" fill="rgba(255,255,255,0.12)" />
          </svg>
        </div>

        {/* Bottom mechanical status deck: Round indicator lamps (left) + Fault/miss counter (right) */}
        <div className="relative mt-2.5 flex items-center justify-between gap-2 rounded-[3px] border border-black/70 bg-[#17191c] px-2.5 py-2 shadow-[inset_0_2px_6px_rgba(0,0,0,0.88)]">
          {/* Rounds completed lamps */}
          <div className="flex items-center gap-2">
            <span className="font-mono text-[0.6rem] font-bold tracking-[0.1em] text-stone-400">
              {text('skillbar_rounds', 'SYNC')}
            </span>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: settings.rounds }, (_, i) => {
                const done = i < round;
                return (
                  <span
                    key={i}
                    className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                      done
                        ? 'border-[#143d22] bg-[radial-gradient(circle_at_35%_30%,#8bf2ab,#2ea855_65%,#145429)] shadow-[0_0_6px_rgba(46,168,85,0.45)]'
                        : 'border-black/85 bg-[radial-gradient(circle_at_35%_30%,#2c3036,#141619_75%)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]'
                    }`}
                  >
                    {done && (
                      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden="true">
                        <path
                          d="M2.2 6.3 L4.8 8.8 L9.8 3.2"
                          fill="none"
                          stroke="#072110"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>
                );
              })}
            </div>
            <span className="font-mono text-[0.65rem] font-bold text-stone-300">
              {round}/{settings.rounds}
            </span>
          </div>

          {/* Misses / Zero-fault mechanical indicator */}
          <div className="flex items-center gap-2">
            {settings.misses === 0 ? (
              <span className="flex items-center gap-1.5 rounded-[2px] border border-[#4a3518] bg-[#241b10] px-2 py-0.5 font-mono text-[0.6rem] font-bold tracking-[0.08em] text-[#e0b865] uppercase">
                <span className="h-1.5 w-1.5 rotate-45 bg-[#e0523c]" />
                {text('no_misses', 'No misses allowed')}
              </span>
            ) : (
              <>
                <span className="font-mono text-[0.6rem] font-bold tracking-[0.08em] text-stone-400">
                  {text('misses', 'Misses {used} / {allowed}', { used: misses, allowed: settings.misses })}
                </span>
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: settings.misses }, (_, i) => {
                    const tripped = i < misses;
                    return (
                      <span
                        key={i}
                        className={`flex h-3.5 w-3.5 rotate-45 items-center justify-center rounded-[1.5px] border ${
                          tripped
                            ? 'border-[#4a1410] bg-[radial-gradient(circle_at_35%_30%,#f58a7e,#cf3529_65%,#6e1610)] shadow-[0_0_6px_rgba(207,53,41,0.5)]'
                            : 'border-black/85 bg-[#1d2024] shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]'
                        }`}
                      >
                        {tripped && (
                          <svg viewBox="0 0 12 12" className="h-2 w-2 -rotate-45" aria-hidden="true">
                            <path d="M3 3 L9 9 M9 3 L3 9" fill="none" stroke="#2b0806" strokeWidth="2.2" strokeLinecap="round" />
                          </svg>
                        )}
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Bottom corner fasteners */}
        <div className="relative mt-2 flex items-center justify-between">
          <Fastener kind="phillips" angle={104} />
          <Fastener kind="phillips" angle={38} />
        </div>
      </div>
    </Shell>
  );
}
