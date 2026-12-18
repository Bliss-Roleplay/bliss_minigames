// Free edition (GPL-3.0): the everyday games. The release packager builds it with VC_EDITION=free, and then
// vite.config.ts points '@edition' here, so no paid game's code is in the free build.
import { Lockpick } from '../games/Lockpick';
import { Skillbar } from '../games/Skillbar';
import { Sequence } from '../games/Sequence';
import { Check } from '../games/Check';
import type { Edition } from '../types';

export const GAMES: Edition = {
  lockpick: { component: Lockpick, preview: { pins: 3, sweetSpot: 10, wear: 60, timeMs: 40000, turnMs: 700 } },
  skillbar: { component: Skillbar, preview: { rounds: 4, zone: 13, speed: 0.9, speedRamp: 0.12, misses: 1, zoneMin: 8 } },
  sequence: { component: Sequence, preview: { length: 7, timeMs: 7000, keys: ['W', 'A', 'S', 'D', 'E'] } },
  skillcheck: {
    component: Check,
    preview: { stages: [{ zone: 40, speed: 1.5 }, { zone: 40, speed: 1.5 }, { zone: 25, speed: 1.75 }], keys: ['E'], degreesPerSecond: 180, zoneMin: 120 },
  },
};
