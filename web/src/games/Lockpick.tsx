// Lockpick: turn the pick (mouse or A / D) to find the sweet spot, hold E / Space to turn the lock. Off the spot
// the lock only turns part of the way and forcing it wears the pick; it breaks at 0. One lock turn per pin.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Fastener, KeyText, Shell, formatClock, isAction, playSound, useFrame, useOnce, useReport, useText, type OnDone } from './shared';

export interface LockpickSettings {
  title?: string;
  pins: number;
  /** Half-width in degrees where the lock turns all the way. */
  sweetSpot: number;
  /** Pick health lost per second while forcing (health starts at 100). */
  wear: number;
  timeMs: number;
  /** Time a pin takes to turn fully at the sweet spot (fixed by Lua). */
  turnMs: number;
}

const RANGE = 85; // the pick moves between -85° and +85°
const FALLOFF = 45; // degrees past the sweet spot where the lock stops turning at all
const KEY_SPEED = 90; // degrees per second with A / D
const RELEASE_SPEED = 2.5; // turns per second the lock springs back when let go
const SET_MS = 300; // pin set flash and lock reset
const ARM_MS = 150; // tension keys pressed before this are the key that opened the game: ignored
const DIAL_CX = 110;
const DIAL_CY = 110;
const randomSpot = () => (Math.random() * 2 - 1) * (RANGE - 10);

/** Generates a coiled brass spring SVG path between topY and bottomY. */
function coilPath(centerX: number, topY: number, bottomY: number, coils: number, width: number): string {
  const span = Math.max(8, bottomY - topY);
  const step = span / (coils * 2);
  const parts: string[] = [`M ${centerX.toFixed(1)} ${topY.toFixed(1)}`];
  for (let i = 1; i <= coils * 2; i++) {
    const posY = topY + i * step;
    const posX = i === coils * 2 ? centerX : centerX + (i % 2 === 1 ? width : -width);
    parts.push(`L ${posX.toFixed(1)} ${posY.toFixed(1)}`);
  }
  return parts.join(' ');
}

export function Lockpick({ settings, onDone }: { settings: LockpickSettings; onDone: OnDone }) {
  const finish = useOnce(onDone);
  const text = useText();
  const startedAt = useRef(performance.now());
  const endAt = useRef(startedAt.current + settings.timeMs);

  const stateRef = useRef({
    pick: 0,
    sweet: randomSpot(),
    turn: 0,
    health: 100,
    pin: 0,
    holding: false,
    keys: { left: false, right: false },
    setUntil: 0,
    lastSecond: Math.ceil(settings.timeMs / 1000),
    wasSet: false,
  });

  const [pinCount, setPinCount] = useState(0);
  const [pinFlash, setPinFlash] = useState(false);
  const [leftMs, setLeftMs] = useState(settings.timeMs);

  const lockRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLDivElement>(null);
  const plugGroupRef = useRef<SVGGElement>(null);
  const wrenchGroupRef = useRef<SVGGElement>(null);
  const pickGroupRef = useRef<SVGGElement>(null);
  const pickBladeRef = useRef<SVGPathElement>(null);
  const pickHighlightRef = useRef<SVGPathElement>(null);
  const pickStressRef = useRef<SVGPathElement>(null);
  const pickCrackRef = useRef<SVGPathElement>(null);
  const setGlowRef = useRef<SVGCircleElement>(null);
  const activeKeyPinRef = useRef<SVGRectElement>(null);
  const activeDriverPinRef = useRef<SVGRectElement>(null);
  const activeSpringRef = useRef<SVGPathElement>(null);
  const healthFillRef = useRef<HTMLDivElement>(null);
  const healthPctRef = useRef<HTMLSpanElement>(null);
  const strainLedRef = useRef<HTMLSpanElement>(null);

  useReport(pinCount, settings.pins, leftMs);

  // Precomputed engraved bezel degree ticks along the upper arc (-85°..+85°).
  const bezelTicks = useMemo(
    () =>
      Array.from({ length: 19 }, (_, i) => {
        const deg = -90 + i * 10;
        const major = deg % 30 === 0;
        const rad = ((deg - 90) * Math.PI) / 180;
        const outerR = 92;
        const innerR = major ? 83 : 87;
        return {
          deg,
          major,
          x1: DIAL_CX + outerR * Math.cos(rad),
          y1: DIAL_CY + outerR * Math.sin(rad),
          x2: DIAL_CX + innerR * Math.cos(rad),
          y2: DIAL_CY + innerR * Math.sin(rad),
        };
      }),
    [],
  );

  useEffect(() => {
    const move = (event: MouseEvent) => {
      const rect = lockRef.current?.getBoundingClientRect();
      if (!rect) return;
      const normX = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      stateRef.current.pick = Math.max(-RANGE, Math.min(RANGE, normX * RANGE));
    };
    const key = (down: boolean) => (event: KeyboardEvent) => {
      const keyName = event.key.toLowerCase();
      if (keyName === 'a' || event.key === 'ArrowLeft') stateRef.current.keys.left = down;
      if (keyName === 'd' || event.key === 'ArrowRight') stateRef.current.keys.right = down;
      if (!isAction(event)) return;
      // Tension needs a fresh press: a held key (auto-repeat) or the press that opened the game never counts.
      if (down && (event.repeat || event.timeStamp - startedAt.current < ARM_MS)) return;
      stateRef.current.holding = down;
    };
    const keyDown = key(true);
    const keyUp = key(false);
    const mouseDown = (event: MouseEvent) => {
      if (event.button === 0) stateRef.current.holding = true;
    };
    const mouseUp = (event: MouseEvent) => {
      if (event.button === 0) stateRef.current.holding = false;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('mousedown', mouseDown);
    window.addEventListener('mouseup', mouseUp);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('mousedown', mouseDown);
      window.removeEventListener('mouseup', mouseUp);
    };
  }, []);

  useFrame((now, dt) => {
    const state = stateRef.current;
    const left = endAt.current - now;
    if (left <= 0) return finish(false, 'timeout');

    const sec = Math.ceil(left / 1000);
    if (sec !== state.lastSecond) {
      state.lastSecond = sec;
      setLeftMs(left);
    }

    if (state.keys.left) state.pick = Math.max(-RANGE, state.pick - KEY_SPEED * dt);
    if (state.keys.right) state.pick = Math.min(RANGE, state.pick + KEY_SPEED * dt);

    const off = Math.abs(state.pick - state.sweet);
    const maxTurn = off <= settings.sweetSpot ? 1 : Math.max(0, 1 - (off - settings.sweetSpot) / FALLOFF);
    let forcing = false;
    if (state.holding && now >= state.setUntil) {
      state.turn = Math.min(maxTurn, state.turn + (dt * 1000) / settings.turnMs);
      if (state.turn >= maxTurn - 0.001 && maxTurn < 1) {
        forcing = true;
        state.health -= settings.wear * dt;
        if (state.health <= 0) {
          playSound('miss');
          return finish(false, 'failed', 'fail_pick_broke');
        }
      }
    } else {
      state.turn = Math.max(0, state.turn - dt * RELEASE_SPEED);
    }

    if (state.turn >= 1) {
      state.pin += 1;
      if (state.pin >= settings.pins) return finish(true);
      playSound('pinSet');
      state.turn = 0;
      state.holding = false;
      state.sweet = randomSpot();
      state.setUntil = now + SET_MS;
      setPinCount(state.pin);
    }

    const isSetWindow = now < state.setUntil;
    if (isSetWindow !== state.wasSet) {
      state.wasSet = isSetWindow;
      setPinFlash(isSetWindow);
    }

    // Direct DOM / SVG updates at 60 fps (zero React re-renders per frame).
    const healthClamped = Math.max(0, Math.min(100, state.health));
    const wearRatio = 1 - healthClamped / 100;

    if (plugGroupRef.current) {
      plugGroupRef.current.setAttribute('transform', `rotate(${(state.turn * 90).toFixed(2)} ${DIAL_CX} ${DIAL_CY})`);
    }
    if (wrenchGroupRef.current) {
      const flexDeg = forcing ? 2.4 + Math.sin(now * 0.085) * 1.1 : state.holding ? 0.6 : 0;
      wrenchGroupRef.current.setAttribute('transform', `rotate(${flexDeg.toFixed(2)} ${DIAL_CX} ${DIAL_CY + 24})`);
    }
    if (pickGroupRef.current) {
      const tremble = forcing ? (Math.random() - 0.5) * 2.8 : 0;
      pickGroupRef.current.setAttribute('transform', `rotate(${(state.pick + tremble).toFixed(2)} ${DIAL_CX} ${DIAL_CY})`);
    }

    // Physical pick bending & heat/fatigue discolouration as health drops.
    const bendPx = wearRatio * 8.5 + (forcing ? 3.2 : 0);
    const bladeD = `M ${DIAL_CX} ${DIAL_CY - 4} Q ${(DIAL_CX + bendPx).toFixed(2)} ${DIAL_CY - 42} ${(DIAL_CX + bendPx * 0.45).toFixed(2)} ${DIAL_CY - 82} L ${(DIAL_CX + bendPx * 0.45 - 4.5).toFixed(2)} ${DIAL_CY - 88}`;
    if (pickBladeRef.current) {
      pickBladeRef.current.setAttribute('d', bladeD);
      const bladeColor = forcing
        ? '#cf5638'
        : healthClamped < 30
          ? '#a85a44'
          : healthClamped < 65
            ? '#a39784'
            : '#c9cfd6';
      pickBladeRef.current.setAttribute('stroke', bladeColor);
    }
    if (pickHighlightRef.current) {
      pickHighlightRef.current.setAttribute('d', bladeD);
      pickHighlightRef.current.setAttribute('opacity', (0.65 - wearRatio * 0.45).toFixed(2));
    }
    if (pickStressRef.current) {
      const stressD = `M ${(DIAL_CX + bendPx * 0.52).toFixed(2)} ${DIAL_CY - 24} Q ${(DIAL_CX + bendPx).toFixed(2)} ${DIAL_CY - 42} ${(DIAL_CX + bendPx * 0.65).toFixed(2)} ${DIAL_CY - 62}`;
      pickStressRef.current.setAttribute('d', stressD);
      pickStressRef.current.setAttribute('opacity', Math.min(0.95, wearRatio * 0.9 + (forcing ? 0.45 : 0)).toFixed(2));
    }
    if (pickCrackRef.current) {
      const crackX = DIAL_CX + bendPx * 0.85;
      const crackY = DIAL_CY - 44;
      pickCrackRef.current.setAttribute('d', `M ${(crackX - 2.6).toFixed(1)} ${crackY} L ${(crackX + 2.2).toFixed(1)} ${crackY - 3}`);
      pickCrackRef.current.setAttribute('opacity', healthClamped < 50 ? Math.min(1, (50 - healthClamped) / 35).toFixed(2) : '0');
    }

    if (setGlowRef.current) {
      setGlowRef.current.setAttribute('opacity', isSetWindow ? '0.85' : '0');
    }

    if (shakeRef.current) {
      const shakeX = forcing ? (Math.random() - 0.5) * 3.4 : 0;
      const shakeY = forcing ? (Math.random() - 0.5) * 2.2 : 0;
      shakeRef.current.style.transform = `translate3d(${shakeX.toFixed(2)}px, ${shakeY.toFixed(2)}px, 0)`;
    }

    // Active chamber pin lift follows cylinder turn toward the shear line.
    if (activeKeyPinRef.current && activeDriverPinRef.current && activeSpringRef.current) {
      const lift = state.turn * 17;
      const keyTopY = 58 - lift;
      const driverTopY = keyTopY - 19;
      activeKeyPinRef.current.setAttribute('y', keyTopY.toFixed(1));
      activeDriverPinRef.current.setAttribute('y', driverTopY.toFixed(1));
      const chamberCenterX = Number(activeSpringRef.current.dataset.cx ?? '0');
      activeSpringRef.current.setAttribute('d', coilPath(chamberCenterX, 11, driverTopY, 5, 4.2));
    }

    // Stamped pick integrity bar + numeric % + forcing indicator lamp.
    if (healthFillRef.current) {
      healthFillRef.current.style.width = `${healthClamped.toFixed(1)}%`;
      healthFillRef.current.style.background =
        healthClamped < 30
          ? 'linear-gradient(90deg, #7a1f18 0%, #cf4332 100%)'
          : healthClamped < 65
            ? 'linear-gradient(90deg, #75531a 0%, #c98f2c 100%)'
            : 'linear-gradient(90deg, #52585f 0%, #aeb6bf 100%)';
    }
    if (healthPctRef.current) {
      healthPctRef.current.textContent = `${Math.ceil(healthClamped)}%`;
    }
    if (strainLedRef.current) {
      const lowHealth = healthClamped < 30;
      strainLedRef.current.style.backgroundColor = forcing ? '#e64732' : lowHealth ? '#c97b1e' : '#24272b';
      strainLedRef.current.style.boxShadow = forcing ? '0 0 8px rgba(230,71,50,0.75)' : 'inset 0 1px 2px rgba(0,0,0,0.85)';
    }
  });

  const stampTitle = `${text('lockpick_stamp', 'PT-6 // CYLINDER')} · ${(settings.title ?? text('game_lockpick', 'Lockpick')).toUpperCase()}`;
  const chamberW = 160;
  const chamberInset = 18;
  const chamberStep = (chamberW - chamberInset * 2) / Math.max(1, settings.pins);

  return (
    <Shell
      hint={<KeyText text={text('hint_lockpick', 'Mouse or [A] [D] to aim, hold [E] to turn')} />}
    >
      {/* Heavy weathered brass-and-steel mortise lock housing */}
      <div
        ref={shakeRef}
        className="relative w-full overflow-hidden rounded-[5px] border-2 border-[#181715] p-3 shadow-[0_16px_38px_rgba(0,0,0,0.84),inset_0_1px_0_rgba(255,255,255,0.16)]"
        style={{
          background:
            'repeating-linear-gradient(91deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 1px, transparent 1px, transparent 4px), linear-gradient(155deg, #3a3936 0%, #2a2926 48%, #1e1d1b 100%)',
        }}
      >
        {/* Subtle brushed metal grain */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.1] mix-blend-overlay" aria-hidden="true">
          <filter id="lockpick-metal-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.95 0.35" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#lockpick-metal-grain)" />
        </svg>

        {/* Top plate bar with corner screws and stamped maker designation */}
        <div className="relative mb-2.5 flex items-center justify-between border-b border-black/60 pb-1.5 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center gap-2">
            <Fastener kind="phillips" angle={22} />
            <span className="font-mono text-[0.65rem] font-bold tracking-[0.12em] text-[#c9b995]/85 [text-shadow:0_1px_0_rgba(0,0,0,0.85)]">
              {stampTitle}
            </span>
          </div>
          <Fastener kind="phillips" angle={84} />
        </div>

        {/* Main body: Face-on brass lock cylinder (left, w-56 for exact mouse range) + Cutaway pin chambers & gauges (right) */}
        <div className="relative flex items-center gap-3">
          {/* Left: Brass pin-tumbler cylinder face */}
          <div ref={lockRef} className="relative h-56 w-56 shrink-0 select-none">
            <svg viewBox="0 0 220 220" className="h-full w-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]" aria-hidden="true">
              <defs>
                <linearGradient id="lock-escutcheon" x1="12%" y1="8%" x2="88%" y2="92%">
                  <stop offset="0%" stopColor="#9c8252" />
                  <stop offset="32%" stopColor="#695532" />
                  <stop offset="68%" stopColor="#42351f" />
                  <stop offset="100%" stopColor="#7d663d" />
                </linearGradient>
                <radialGradient id="lock-plug-brass" cx="42%" cy="38%" r="65%">
                  <stop offset="0%" stopColor="#dfc07a" />
                  <stop offset="55%" stopColor="#b28e48" />
                  <stop offset="88%" stopColor="#785c29" />
                  <stop offset="100%" stopColor="#523e1a" />
                </radialGradient>
                <linearGradient id="lock-steel-wrench" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#9ea5ad" />
                  <stop offset="55%" stopColor="#5c626a" />
                  <stop offset="100%" stopColor="#2e3238" />
                </linearGradient>
                <linearGradient id="lock-pick-handle" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#2b2e33" />
                  <stop offset="45%" stopColor="#555a61" />
                  <stop offset="100%" stopColor="#1e2024" />
                </linearGradient>
              </defs>

              {/* Recessed steel mounting housing */}
              <circle cx={DIAL_CX} cy={DIAL_CY} r="104" fill="#171614" stroke="#0d0c0b" strokeWidth="2" />
              {/* Outer chamfered brass escutcheon ring */}
              <circle cx={DIAL_CX} cy={DIAL_CY} r="99" fill="url(#lock-escutcheon)" stroke="#261f12" strokeWidth="2" />
              <circle cx={DIAL_CX} cy={DIAL_CY} r="80" fill="#211b11" stroke="#362c1a" strokeWidth="1.2" />

              {/* Subtle engraved radial orientation ticks on the brass collar */}
              {bezelTicks.map((tick) => (
                <line
                  key={tick.deg}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  stroke={tick.major ? '#241c0e' : '#3a2e18'}
                  strokeWidth={tick.major ? 1.8 : 1}
                  opacity={tick.major ? 0.78 : 0.45}
                />
              ))}

              {/* Pin-set collar flash ring */}
              <circle
                ref={setGlowRef}
                cx={DIAL_CX}
                cy={DIAL_CY}
                r="75"
                fill="none"
                stroke="#63c77f"
                strokeWidth="3.5"
                opacity="0"
              />

              {/* Dark shear gap around the rotating plug */}
              <circle cx={DIAL_CX} cy={DIAL_CY} r="73" fill="#0d0b08" />

              {/* Rotating brass plug + paracentric keyway + seated tension wrench */}
              <g ref={plugGroupRef} transform={`rotate(0 ${DIAL_CX} ${DIAL_CY})`}>
                <circle cx={DIAL_CX} cy={DIAL_CY} r="70" fill="url(#lock-plug-brass)" stroke="#3b2d14" strokeWidth="1.5" />
                {/* Concentric machined lathe rings & keyhole scratches */}
                <circle cx={DIAL_CX} cy={DIAL_CY} r="58" fill="none" stroke="rgba(45,32,12,0.22)" strokeWidth="1" />
                <circle cx={DIAL_CX} cy={DIAL_CY} r="44" fill="none" stroke="rgba(255,236,184,0.16)" strokeWidth="0.8" />
                <line x1="78" y1="92" x2="96" y2="104" stroke="rgba(255,244,210,0.22)" strokeWidth="0.9" />
                <line x1="124" y1="118" x2="146" y2="128" stroke="rgba(35,24,10,0.3)" strokeWidth="0.9" />
                <line x1="88" y1="134" x2="102" y2="122" stroke="rgba(255,244,210,0.18)" strokeWidth="0.8" />

                {/* Pin-tumbler paracentric warded keyway */}
                <path
                  d="M 103 68 L 117 68 L 117 86 L 112 91 L 112 103 L 118 109 L 118 122 L 113 128 L 116 146 L 104 146 L 107 128 L 102 121 L 102 107 L 108 101 L 108 90 L 103 84 Z"
                  fill="#0b0a09"
                  stroke="#3b2c14"
                  strokeWidth="1.4"
                />
                {/* Top brass key pin tip peeking down inside the keyway */}
                <rect x="106.5" y="70" width="7" height="10" rx="2" fill="#c7a455" opacity="0.72" />

                {/* Tension wrench seated at the bottom of the keyway */}
                <g ref={wrenchGroupRef}>
                  <path
                    d="M 107 134 L 113 134 L 113 158 L 166 184 L 161 193 L 104 164 Z"
                    fill="url(#lock-steel-wrench)"
                    stroke="#141618"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                  {/* Chamfer edge sheen on tension wrench arm */}
                  <line x1="112" y1="158" x2="162" y2="185" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
                </g>
              </g>

              {/* Lockpick rotating with mouse / A / D, visibly bending & discolouring with wear */}
              <g ref={pickGroupRef} transform={`rotate(0 ${DIAL_CX} ${DIAL_CY})`}>
                {/* Spring-steel pick blade (path deformed in useFrame) */}
                <path
                  ref={pickBladeRef}
                  d={`M ${DIAL_CX} ${DIAL_CY - 4} Q ${DIAL_CX} ${DIAL_CY - 42} ${DIAL_CX} ${DIAL_CY - 82} L ${DIAL_CX - 4.5} ${DIAL_CY - 88}`}
                  fill="none"
                  stroke="#c9cfd6"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Specular edge along the steel blade */}
                <path
                  ref={pickHighlightRef}
                  d={`M ${DIAL_CX} ${DIAL_CY - 4} Q ${DIAL_CX} ${DIAL_CY - 42} ${DIAL_CX} ${DIAL_CY - 82} L ${DIAL_CX - 4.5} ${DIAL_CY - 88}`}
                  fill="none"
                  stroke="rgba(255,255,255,0.55)"
                  strokeWidth="1.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Heat-fatigue / stress discolouration overlay near the neck */}
                <path
                  ref={pickStressRef}
                  d={`M ${DIAL_CX} ${DIAL_CY - 24} Q ${DIAL_CX} ${DIAL_CY - 42} ${DIAL_CX} ${DIAL_CY - 62}`}
                  fill="none"
                  stroke="#d9532b"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                  opacity="0"
                />
                {/* Fracture notch appearing at low pick health */}
                <path
                  ref={pickCrackRef}
                  d={`M ${DIAL_CX - 2.6} ${DIAL_CY - 44} L ${DIAL_CX + 2.2} ${DIAL_CY - 47}`}
                  fill="none"
                  stroke="#170a08"
                  strokeWidth="1.8"
                  opacity="0"
                />
                {/* Pivot rivet collar where blade enters the keyway */}
                <circle cx={DIAL_CX} cy={DIAL_CY - 2} r="4.5" fill="url(#lock-pick-handle)" stroke="#111214" strokeWidth="1.2" />
              </g>

              {/* Outer collar slotted screws at top/bottom */}
              <g>
                <circle cx={DIAL_CX} cy="202" r="4.2" fill="#4f4025" stroke="#1c160c" strokeWidth="1" />
                <line x1={DIAL_CX - 2.8} y1="201.2" x2={DIAL_CX + 2.8} y2="202.8" stroke="#18130a" strokeWidth="1.1" />
              </g>
            </svg>
          </div>

          {/* Right: Cutaway pin-tumbler stack + stamped pick-wear gauge + clock */}
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            {/* Cutaway Pin Chamber Window */}
            <div className="rounded-[3px] border border-black/75 bg-[#151412] p-2 shadow-[inset_0_2px_7px_rgba(0,0,0,0.9)]">
              <div className="mb-1 flex items-center justify-between font-mono text-[0.58rem] font-bold tracking-[0.1em] text-stone-400">
                <span>{text('lockpick_pins', 'PINS')}</span>
                <span className={pinFlash ? 'text-[#7be098]' : 'text-[#d9c48c]'}>
                  {pinCount} / {settings.pins}
                </span>
              </div>

              <svg viewBox={`0 0 ${chamberW} 96`} className="block h-[5.75rem] w-full" aria-hidden="true">
                <defs>
                  <linearGradient id="pin-brass" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#7a5d25" />
                    <stop offset="40%" stopColor="#e2c278" />
                    <stop offset="80%" stopColor="#a8843b" />
                    <stop offset="100%" stopColor="#5e461a" />
                  </linearGradient>
                  <linearGradient id="pin-driver" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#5c4928" />
                    <stop offset="45%" stopColor="#bda164" />
                    <stop offset="100%" stopColor="#4a3a1e" />
                  </linearGradient>
                </defs>

                {/* Upper bible block + lower plug cutaway background */}
                <rect x="0" y="4" width={chamberW} height="37" rx="2" fill="#23211e" stroke="#0d0c0b" strokeWidth="1" />
                <rect x="0" y="43" width={chamberW} height="38" rx="2" fill="#2b2720" stroke="#0d0c0b" strokeWidth="1" />

                {/* Engraved shear line datum */}
                <line x1="2" y1="42" x2={chamberW - 2} y2="42" stroke="#d4b872" strokeWidth="1" strokeDasharray="3 2.5" opacity="0.7" />
                <polygon points="2,39.5 6.5,42 2,44.5" fill="#d4b872" opacity="0.75" />
                <polygon points={`${chamberW - 2},39.5 ${chamberW - 6.5},42 ${chamberW - 2},44.5`} fill="#d4b872" opacity="0.75" />
                <text x={chamberW - 4} y="37" textAnchor="end" fontSize="5" fontFamily="monospace" fontWeight="700" fill="#c7ae73" opacity="0.65">
                  {text('lockpick_shear', 'SHEAR')}
                </text>

                {Array.from({ length: settings.pins }, (_, i) => {
                  const centerX = chamberInset + chamberStep * (i + 0.5);
                  const isSet = i < pinCount;
                  const isActive = i === pinCount;
                  const pinW = Math.min(13, chamberStep * 0.44);
                  // Set pins rest flush at the shear line (y = 42); unset pins sit lower in the plug.
                  const keyTopY = isSet ? 42 : 58;
                  const driverTopY = keyTopY - 19;

                  return (
                    <g key={i}>
                      {/* Milled vertical pin bore */}
                      <rect
                        x={centerX - pinW / 2 - 2}
                        y="8"
                        width={pinW + 4}
                        height="71"
                        rx="1.5"
                        fill="#0e0d0c"
                        stroke={isActive ? '#a88c4a' : '#1f1d1a'}
                        strokeWidth={isActive ? 1.1 : 0.7}
                      />

                      {/* Coiled steel spring */}
                      <path
                        ref={isActive ? activeSpringRef : undefined}
                        data-cx={centerX}
                        d={coilPath(centerX, 11, driverTopY, 5, Math.min(4.2, pinW * 0.36))}
                        fill="none"
                        stroke={isSet ? '#808890' : '#656b73'}
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                      />

                      {/* Upper driver pin */}
                      <rect
                        ref={isActive ? activeDriverPinRef : undefined}
                        x={centerX - pinW / 2}
                        y={driverTopY}
                        width={pinW}
                        height="18"
                        rx="1.5"
                        fill="url(#pin-driver)"
                        stroke="#1c160c"
                        strokeWidth="0.8"
                      />

                      {/* Lower key pin */}
                      <rect
                        ref={isActive ? activeKeyPinRef : undefined}
                        x={centerX - pinW / 2}
                        y={keyTopY}
                        width={pinW}
                        height="18"
                        rx="2"
                        fill="url(#pin-brass)"
                        stroke="#1c160c"
                        strokeWidth="0.8"
                      />

                      {/* Colour-blind-safe stamped state symbol beneath each chamber */}
                      {isSet ? (
                        <g>
                          <circle cx={centerX} cy="89" r="5" fill="#214d2e" stroke="#46a363" strokeWidth="0.8" />
                          <path
                            d={`M ${(centerX - 2.3).toFixed(1)} 89.2 L ${(centerX - 0.5).toFixed(1)} 91 L ${(centerX + 2.6).toFixed(1)} 87.2`}
                            fill="none"
                            stroke="#a6f0ba"
                            strokeWidth="1.3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </g>
                      ) : isActive ? (
                        <polygon
                          points={`${centerX},84.5 ${(centerX + 3.8).toFixed(1)},91.5 ${(centerX - 3.8).toFixed(1)},91.5`}
                          fill="#dfb65c"
                        />
                      ) : (
                        <circle cx={centerX} cy="89" r="3" fill="#23221f" stroke="#454139" strokeWidth="0.8" />
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Stamped Pick Wear Gauge */}
            <div className="rounded-[3px] border border-black/75 bg-[#151412] px-2.5 py-2 shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[0.58rem] font-bold tracking-[0.1em]">
                <div className="flex items-center gap-1.5 text-stone-400">
                  <span
                    ref={strainLedRef}
                    className="h-2 w-2 rounded-full border border-black/85 bg-[#24272b] shadow-[inset_0_1px_2px_rgba(0,0,0,0.85)]"
                  />
                  <span className="uppercase">{text('pick_health', 'Pick')}</span>
                </div>
                <span ref={healthPctRef} className="text-stone-300">
                  100%
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-[2px] border border-black/80 bg-[#0d0d0c] shadow-[inset_0_1px_3px_rgba(0,0,0,0.95)]">
                <div
                  ref={healthFillRef}
                  className="h-full"
                  style={{ width: '100%', background: 'linear-gradient(90deg, #52585f 0%, #aeb6bf 100%)' }}
                />
                {/* Etched gauge tick marks */}
                <div className="pointer-events-none absolute inset-0 flex justify-evenly">
                  <span className="h-full w-px bg-black/55" />
                  <span className="h-full w-px bg-black/55" />
                  <span className="h-full w-px bg-black/55" />
                </div>
              </div>
            </div>

            {/* Mechanical Time Remaining Window */}
            <div className="flex items-center justify-between rounded-[3px] border border-black/75 bg-[#121110] px-2.5 py-1.5 shadow-[inset_0_2px_5px_rgba(0,0,0,0.9)]">
              <span className="font-mono text-[0.58rem] font-bold tracking-[0.1em] text-stone-500">
                {text('lockpick_time', 'TIME')}
              </span>
              <span className={`font-mono text-xs font-bold tracking-[0.08em] ${leftMs < 10000 ? 'text-[#e05242]' : 'text-[#d9ceb4]'}`}>
                {formatClock(leftMs)}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom corner fasteners */}
        <div className="relative mt-2.5 flex items-center justify-between">
          <Fastener kind="phillips" angle={128} />
          <Fastener kind="phillips" angle={48} />
        </div>
      </div>
    </Shell>
  );
}
