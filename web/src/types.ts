// Game types shared by App and the editions. Type-only imports: they add no game code to a build.
import type { ComponentType } from 'react';
import type { LockpickSettings } from './games/Lockpick';
import type { SkillbarSettings } from './games/Skillbar';
import type { SequenceSettings } from './games/Sequence';
import type { CheckSettings } from './games/Check';
import type { OnDone } from './games/shared';

/** The settings each game gets from Lua (shared/core.lua: preset, overrides, then the fixed rules). */
export interface GameSettings {
  lockpick: LockpickSettings;
  skillbar: SkillbarSettings;
  sequence: SequenceSettings;
  skillcheck: CheckSettings;
}
export type GameId = keyof GameSettings;

/** The 'start' message from Lua. */
export type Start = { [Game in GameId]: { id: number; game: Game; settings: GameSettings[Game] } }[GameId];

export type GameProps<Game extends GameId> = { settings: GameSettings[Game]; onDone: OnDone };

/**
 * The games one edition ships (src/editions): each game's component, and the settings the browser preview starts it
 * with (medium preset plus the fixed rules).
 */
export type Edition = { [Game in GameId]?: { component: ComponentType<GameProps<Game>>; preview: GameSettings[Game] } };
