// Quick skill check: a needle runs round the ring; press the shown key while it is inside the zone.
// One stage per entry. The shown key out of the zone, another key of the list, or a needle that passes the zone
// fails (lib.skillCheck rules); keys that aren't in the list are ignored.
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyText, Shell, letterOf, playSound, useFrame, useOnce, useReport, useText, type OnDone } from './shared';

export interface CheckSettings {
  title?: string;
  stages: { zone: number; speed: number }[];
  keys: string[];
  degreesPerSecond: number;
  /** Degrees from the top before the zone can start (fixed by Lua). */
  zoneMin: number;
}

const DIAL_CX = 110;
const DIAL_CY = 132;
const ZONE_RADIUS = 67;
const PULSE_MS = 180;
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

function polarPoint(radius: number, deg: number): { posX: number; posY: number } {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { posX: DIAL_CX + radius * Math.cos(rad), posY: DIAL_CY + radius * Math.sin(rad) };
}

function arcPath(radius: number, fromDeg: number, toDeg: number): string {
  const start = polarPoint(radius, fromDeg);
  const end = polarPoint(radius, toDeg);
  const largeArc = toDeg - fromDeg > 180 ? 1 : 0;
  return `M ${start.posX.toFixed(2)} ${start.posY.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.posX.toFixed(2)} ${end.posY.toFixed(2)}`;
}

export function Check({ settings, onDone }: { settings: CheckSettings; onDone: OnDone }) {
  const finish = useOnce(onDone);
  const text = useText();
  const first = settings.stages[0] ?? { zone: 40, speed: 1 };
  const newZone = (size: number) => settings.zoneMin + Math.random() * Math.max(0, 360 - settings.zoneMin - size);

  const initialZone = useMemo(() => newZone(first.zone), [settings.zoneMin, first.zone]);
  const initialKey = useMemo(() => pick(settings.keys), [settings.keys]);

  const stateRef = useRef({
    stage: 0,
    zone: initialZone,
    key: initialKey,
    stageStart: performance.now(),
    pulseUntil: 0,
  });

  const [stageIndex, setStageIndex] = useState(0);
  const [zoneStart, setZoneStart] = useState(initialZone);
  const [activeKey, setActiveKey] = useState(initialKey);

  const watchRef = useRef<HTMLDivElement>(null);
  const handRef = useRef<SVGGElement>(null);
  const shadowHandRef = useRef<SVGGElement>(null);
  const pulseRingRef = useRef<SVGCircleElement>(null);

  useReport(stageIndex, settings.stages.length);

  // Precomputed 60-division chronograph perimeter ticks and cardinal numbers.
  const dialTicks = useMemo(
    () =>
      Array.from({ length: 60 }, (_, i) => {
        const deg = i * 6;
        const cardinal = i % 15 === 0;
        const five = i % 5 === 0 && !cardinal;
        const outer = polarPoint(77, deg);
        const inner = polarPoint(cardinal ? 66 : five ? 69 : 73, deg);
        const labelPt = cardinal ? polarPoint(54, deg) : null;
        const label = i === 0 ? '60' : cardinal ? String(i) : null;
        return { deg, cardinal, five, outer, inner, labelPt, label };
      }),
    [],
  );

  /** Needle angle (degrees from the top) at a time. */
  const angleAt = (time: number) => {
    const stage = settings.stages[stateRef.current.stage] ?? first;
    return (Math.max(0, time - stateRef.current.stageStart) * settings.degreesPerSecond * stage.speed) / 1000;
  };

  useFrame((now) => {
    const state = stateRef.current;
    const stage = settings.stages[state.stage];
    if (!stage) return;
    const angle = angleAt(now);
    if (angle > state.zone + stage.zone) return finish(false, 'failed', 'fail_missed');

    if (handRef.current) {
      handRef.current.setAttribute('transform', `rotate(${angle.toFixed(2)} ${DIAL_CX} ${DIAL_CY})`);
    }
    if (shadowHandRef.current) {
      shadowHandRef.current.setAttribute('transform', `translate(2 2.5) rotate(${angle.toFixed(2)} ${DIAL_CX} ${DIAL_CY})`);
    }

    const pulseLeft = Math.max(0, state.pulseUntil - now);
    const pulseRatio = pulseLeft / PULSE_MS;
    if (pulseRingRef.current) {
      pulseRingRef.current.setAttribute('opacity', (pulseRatio * 0.85).toFixed(3));
    }
    if (watchRef.current) {
      const scale = 1 + pulseRatio * 0.045;
      watchRef.current.style.transform = `scale(${scale.toFixed(4)})`;
    }
  });

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const letter = letterOf(event);
      if (!letter || !settings.keys.includes(letter)) return;
      const state = stateRef.current;
      const stage = settings.stages[state.stage];
      if (!stage) return;
      const angle = angleAt(event.timeStamp);
      if (letter !== state.key) return finish(false, 'failed', 'fail_wrong_key');
      if (angle < state.zone || angle > state.zone + stage.zone) return finish(false, 'failed', 'fail_missed');
      state.stage += 1;
      if (state.stage >= settings.stages.length) return finish(true);
      playSound('hit');
      state.stageStart = event.timeStamp;
      state.zone = newZone(settings.stages[state.stage].zone);
      state.key = pick(settings.keys);
      state.pulseUntil = event.timeStamp + PULSE_MS;
      setStageIndex(state.stage);
      setZoneStart(state.zone);
      setActiveKey(state.key);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [settings, finish]);

  const stage = settings.stages[stageIndex] ?? first;
  const zoneEnd = zoneStart + stage.zone;
  const startOuter = polarPoint(78, zoneStart);
  const startInner = polarPoint(58, zoneStart);
  const endOuter = polarPoint(78, zoneEnd);
  const endInner = polarPoint(58, zoneEnd);
  const midPip = polarPoint(82, zoneStart + stage.zone / 2);
  const dialTitle = (settings.title ?? text('skillcheck_label', 'CHRONO')).toUpperCase();

  return (
    <Shell hint={<KeyText text={text('hint_skillcheck', 'Press the key in the zone')} />}>
      <div className="flex flex-col items-center gap-2 select-none">
        {/* Neutral brushed-steel mechanical stopwatch / chronograph */}
        <div ref={watchRef} className="relative flex items-center justify-center will-change-transform">
          <svg
            viewBox="0 0 220 236"
            className="h-[14.25rem] w-[13.25rem] drop-shadow-[0_14px_28px_rgba(0,0,0,0.8)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="chrono-steel-case" x1="12%" y1="8%" x2="88%" y2="92%">
                <stop offset="0%" stopColor="#9aa1a9" />
                <stop offset="28%" stopColor="#626870" />
                <stop offset="62%" stopColor="#383c42" />
                <stop offset="100%" stopColor="#7a8088" />
              </linearGradient>
              <linearGradient id="chrono-inner-bezel" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#26292e" />
                <stop offset="50%" stopColor="#4c5159" />
                <stop offset="100%" stopColor="#1b1d21" />
              </linearGradient>
              <radialGradient id="chrono-dial-enamel" cx="46%" cy="40%" r="64%">
                <stop offset="0%" stopColor="#f3eee1" />
                <stop offset="70%" stopColor="#e1d9c5" />
                <stop offset="100%" stopColor="#bfb49b" />
              </radialGradient>
              <pattern id="chrono-zone-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="5" height="5" fill="#27794e" />
                <line x1="0" y1="0" x2="0" y2="5" stroke="#1b5938" strokeWidth="1.5" />
              </pattern>
            </defs>

            {/* Top stainless bow loop & knurled winding crown */}
            <path
              d="M 88 26 C 88 6, 132 6, 132 26"
              fill="none"
              stroke="url(#chrono-steel-case)"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <rect x="103" y="25" width="14" height="14" rx="2" fill="#464b52" stroke="#181a1d" strokeWidth="1.2" />
            <rect x="97" y="13" width="26" height="13" rx="3" fill="url(#chrono-steel-case)" stroke="#181a1d" strokeWidth="1.4" />
            {[101, 105, 109, 113, 117, 120].map((knurlX) => (
              <line key={knurlX} x1={knurlX} y1="14.5" x2={knurlX} y2="24.5" stroke="#222529" strokeWidth="1" opacity="0.7" />
            ))}

            {/* Angled mechanical start/stop side pusher */}
            <g transform="rotate(34 110 132)">
              <rect x="104" y="27" width="12" height="11" rx="1.5" fill="#52575f" stroke="#181a1d" strokeWidth="1.2" />
              <rect x="101" y="21" width="18" height="7" rx="2" fill="url(#chrono-steel-case)" stroke="#181a1d" strokeWidth="1.2" />
            </g>

            {/* Outer brushed stainless watch case & inner chamfer */}
            <circle cx={DIAL_CX} cy={DIAL_CY} r="96" fill="url(#chrono-steel-case)" stroke="#15171a" strokeWidth="2.4" />
            <circle cx={DIAL_CX} cy={DIAL_CY} r="87" fill="url(#chrono-inner-bezel)" stroke="#121416" strokeWidth="1.4" />

            {/* Ivory enamel chronograph dial */}
            <circle cx={DIAL_CX} cy={DIAL_CY} r="82" fill="url(#chrono-dial-enamel)" stroke="#26241f" strokeWidth="1.5" />

            {/* Stage-hit mechanical flash ring */}
            <circle
              ref={pulseRingRef}
              cx={DIAL_CX}
              cy={DIAL_CY}
              r="79.5"
              fill="none"
              stroke="#45b86e"
              strokeWidth="3.5"
              opacity="0"
            />

            {/* Painted target sector on the outer chapter track (hatched green + radial end stops for colour-blind safety) */}
            <path
              d={arcPath(ZONE_RADIUS, zoneStart, zoneEnd)}
              fill="none"
              stroke="url(#chrono-zone-hatch)"
              strokeWidth="15"
              strokeLinecap="butt"
            />
            <line x1={startInner.posX} y1={startInner.posY} x2={startOuter.posX} y2={startOuter.posY} stroke="#142e1e" strokeWidth="2" />
            <line x1={endInner.posX} y1={endInner.posY} x2={endOuter.posX} y2={endOuter.posY} stroke="#142e1e" strokeWidth="2" />
            <circle cx={midPip.posX} cy={midPip.posY} r="2.6" fill="#183d27" stroke="#e9e2d0" strokeWidth="0.9" />

            {/* Crisp chapter track rings */}
            <circle cx={DIAL_CX} cy={DIAL_CY} r="74.5" fill="none" stroke="#24221d" strokeWidth="1.1" opacity="0.7" />
            <circle cx={DIAL_CX} cy={DIAL_CY} r="59.5" fill="none" stroke="#24221d" strokeWidth="0.9" opacity="0.45" />

            {/* 60-division perimeter ticks & cardinal numerals */}
            {dialTicks.map((tick) => (
              <g key={tick.deg}>
                <line
                  x1={tick.outer.posX}
                  y1={tick.outer.posY}
                  x2={tick.inner.posX}
                  y2={tick.inner.posY}
                  stroke="#1c1a16"
                  strokeWidth={tick.cardinal ? 1.9 : tick.five ? 1.25 : 0.7}
                  opacity={tick.cardinal ? 0.9 : tick.five ? 0.72 : 0.45}
                />
                {tick.label && tick.labelPt && (
                  <text
                    x={tick.labelPt.posX}
                    y={tick.labelPt.posY + 3}
                    textAnchor="middle"
                    fontSize="8"
                    fontFamily="monospace"
                    fontWeight="700"
                    fill="#2b2822"
                  >
                    {tick.label}
                  </text>
                )}
              </g>
            ))}

            {/* Small neutral maker stamp on lower dial */}
            <text
              x={DIAL_CX}
              y={DIAL_CY + 36}
              textAnchor="middle"
              fontSize="6.4"
              fontFamily="monospace"
              fontWeight="700"
              letterSpacing="1.1"
              fill="#4d483e"
            >
              {dialTitle}
            </text>

            {/* Cast shadow of the sweeping chronograph hand */}
            <g ref={shadowHandRef} transform={`translate(2 2.5) rotate(0 ${DIAL_CX} ${DIAL_CY})`} opacity="0.26">
              <polygon
                points={`${DIAL_CX - 2.6},${DIAL_CY + 24} ${DIAL_CX + 2.6},${DIAL_CY + 24} ${DIAL_CX + 1.1},${DIAL_CY - 75} ${DIAL_CX - 1.1},${DIAL_CY - 75}`}
                fill="#000000"
              />
            </g>

            {/* Sweeping chronograph hand (rotated smoothly via ref at 60 fps) */}
            <g ref={handRef} transform={`rotate(0 ${DIAL_CX} ${DIAL_CY})`}>
              {/* Counterweight tail */}
              <polygon
                points={`${DIAL_CX - 3},${DIAL_CY + 32} ${DIAL_CX + 3},${DIAL_CY + 32} ${DIAL_CX + 1.8},${DIAL_CY} ${DIAL_CX - 1.8},${DIAL_CY}`}
                fill="#1d2228"
              />
              {/* Main blued-steel needle shaft */}
              <polygon
                points={`${DIAL_CX - 2.1},${DIAL_CY} ${DIAL_CX + 2.1},${DIAL_CY} ${DIAL_CX + 1},${DIAL_CY - 62} ${DIAL_CX - 1},${DIAL_CY - 62}`}
                fill="#1b2026"
              />
              {/* High-contrast painted vermilion sweep tip */}
              <polygon
                points={`${DIAL_CX - 1.5},${DIAL_CY - 60} ${DIAL_CX + 1.5},${DIAL_CY - 60} ${DIAL_CX},${DIAL_CY - 79}`}
                fill="#c93622"
              />
            </g>

            {/* Recessed central machined key-prompt window (layered above pinion so letter stays 100% legible) */}
            <circle cx={DIAL_CX} cy={DIAL_CY} r="23.5" fill="#181a1d" stroke="#5b616a" strokeWidth="2.2" />
            <circle cx={DIAL_CX} cy={DIAL_CY} r="19.5" fill="#272b30" stroke="#0d0e10" strokeWidth="1.2" />
            <rect x={DIAL_CX - 14.5} y={DIAL_CY - 14.5} width="29" height="29" rx="4" fill="#ece6d6" stroke="#15171a" strokeWidth="1.4" />
            <rect x={DIAL_CX - 12.5} y={DIAL_CY - 12.5} width="25" height="24" rx="2.8" fill="#f7f3e8" />
            <text
              x={DIAL_CX}
              y={DIAL_CY + 6.5}
              textAnchor="middle"
              fontSize="19"
              fontFamily="monospace"
              fontWeight="800"
              fill="#191b1e"
            >
              {activeKey}
            </text>

            {/* Curved watch crystal glass specular reflection */}
            <path
              d="M 46 102 A 74 74 0 0 1 146 62"
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Compact machined stage indicator bar when multi-stage */}
        {settings.stages.length > 1 && (
          <div className="flex items-center gap-2 rounded-[3px] border border-[#191b1e] bg-gradient-to-b from-[#34383e] to-[#222529] px-3 py-1 shadow-[0_6px_16px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.14)]">
            <div className="flex items-center gap-1.5">
              {settings.stages.map((_, i) => {
                const done = i < stageIndex;
                const current = i === stageIndex;
                return (
                  <span
                    key={i}
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border ${
                      done
                        ? 'border-[#143d22] bg-[radial-gradient(circle_at_35%_30%,#86f0a7,#2ba652_65%,#145429)]'
                        : current
                          ? 'border-[#614517] bg-[radial-gradient(circle_at_35%_30%,#fae09b,#d99a26_68%,#754b0a)]'
                          : 'border-black/85 bg-[#15171a] shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]'
                    }`}
                  >
                    {done && (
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
                    )}
                    {current && <span className="h-1 w-1 rounded-full bg-[#241604]" />}
                  </span>
                );
              })}
            </div>
            <span className="font-mono text-[0.62rem] font-bold tracking-[0.08em] text-stone-300">
              {Math.min(settings.stages.length, stageIndex + 1)}/{settings.stages.length}
            </span>
          </div>
        )}
      </div>
    </Shell>
  );
}
