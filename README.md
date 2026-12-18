# bliss_minigames

![Bliss Minigames: lockpick, timing bar, key sequence and skill check](https://raw.githubusercontent.com/Bliss-Roleplay/bliss_minigames/main/.github/cover.png)

Four minigames for FiveM: lockpick, timing bar, key sequence and ring skill check. Your script starts one, the player plays it, and you get back whether they passed and, if not, why.

Eight more games for heists and jobs come in the paid edition: see [More games](#more-games).

It works on Qbox, QBCore, ESX and standalone servers. The only dependency is `ox_lib`.

## Setup

1. Put the `bliss_minigames` folder in your `resources` folder.
2. Add it to `server.cfg` after `ox_lib`:

   ```cfg
   ensure ox_lib
   ensure bliss_minigames
   ```

3. In game, try a game with `/minigame lockpick hard` (see [Test command](#test-command)).

All settings are in `config.lua` (shared) and `config.server.lua` (server only).

## The games

Every game can be quit with Esc, which counts as `cancelled`.

### Lockpick

Move the pick with the mouse (or A / D) to find the sweet spot, then hold E, Space or the left mouse button to turn the lock. Off the spot the lock only turns part of the way, and forcing it wears the pick down. The pick breaks at 0. One full turn sets a pin.

| Setting | Meaning |
|---|---|
| `pins` | Pins to set (1 to 8) |
| `sweetSpot` | Half-width of the sweet spot in degrees (2 to 45) |
| `wear` | Pick health lost per second while forcing; the pick starts at 100 (5 to 300) |
| `timeMs` | Time limit in ms (3000 to 60000) |

Tension only counts on a fresh press: holding E from the interaction that opened the game does nothing.

### Timing (skillbar)

A needle sweeps across a bar. Press E or Space while it is inside the zone. After each hit the zone moves and the needle starts again, a little faster.

| Setting | Meaning |
|---|---|
| `rounds` | Hits needed (1 to 12) |
| `zone` | Zone width, % of the bar (3 to 50) |
| `speed` | Needle speed in bar widths per second (0.2 to 3) |
| `speedRamp` | Extra speed per hit, 0.12 = 12 % faster (0 to 0.5) |
| `misses` | Misses allowed (0 to 10) |

### Sequence

Press the shown keys in order before time runs out. One wrong key fails.

| Setting | Meaning |
|---|---|
| `length` | Number of keys (2 to 20) |
| `timeMs` | Time limit in ms (1000 to 30000) |
| `keys` | Letters or digits to pick from, e.g. `{ 'W', 'A', 'S', 'D' }` |

### Skill check

A needle runs round a ring. Press the shown key while it is inside the zone. It takes the same arguments as `lib.skillCheck` and uses the same easy / medium / hard numbers, so it can replace it directly. Keys that aren't in the list are ignored, so a stray Shift won't fail it.

## More games

The paid edition adds eight games in the same style, with the same exports and server checks:

- **Thermite**: keep the cursor on the burn point as it cuts along a bent seam.
- **Keypad**: crack a door code Mastermind-style, with smudged keys as clues.
- **Drill**: hold the pressure inside a moving safe band without snapping the bit.
- **Hotwire**: twist the right wires together in the order on the diagram.
- **Safecrack**: turn a combination dial and listen for the gate on a contact mic.
- **Circuit**: rotate PCB tiles to route power around burnt spots to the lock.
- **Pour**: fill cylinders to the line while each reagent flows at its own pace.
- **Signal**: tune an oscilloscope trace to match a drifting target.

It replaces this folder: same resource name and exports, so nothing else changes.

## Client exports

```lua
-- Blocks until the game ends.
local passed, reason = exports.bliss_minigames:play('lockpick', 'hard')

-- Default difficulty with some settings changed.
local passed, reason = exports.bliss_minigames:play('skillbar', { rounds = 2, misses = 0 })

-- A difficulty plus changes.
local passed, reason = exports.bliss_minigames:play('sequence', { difficulty = 'easy', length = 4 })

-- Same arguments as lib.skillCheck.
local passed = exports.bliss_minigames:skillCheck({ 'easy', 'easy', 'medium' }, { 'w', 'a', 's', 'd' })

-- When you can't wait (inside a menu callback, for example).
exports.bliss_minigames:playAsync('lockpick', 'medium', function(passed, reason)
    print(passed, reason)
end)
```

| Export | Returns |
|---|---|
| `play(game, opts?)` | `passed, reason` |
| `lockpick(opts?)`, `skillbar(opts?)`, `sequence(opts?)`, one per game | `passed, reason` |
| `skillCheck(difficulty, inputs?)` | `passed, reason` |
| `playAsync(game, opts?, callback)` | nothing; calls `callback(passed, reason)` |
| `isActive()` / `skillCheckActive()` | `true` while a game runs |
| `cancel()` / `cancelSkillCheck()` | ends the running game as `cancelled` |

`game` is any game in `Config.Games` (`'lockpick'`, `'skillbar'`, `'sequence'`, ...) or `'skillcheck'`. `opts` is a difficulty name, or a table with an optional `difficulty` and any settings to change.

### Reasons

When `passed` is `false`, `reason` says why:

| Reason | When |
|---|---|
| `failed` | The player lost (pick broke, wrong key, too many misses) |
| `cancelled` | The player pressed Esc, your script called `cancel()`, or the resource that started the game stopped |
| `timeout` | The game ran out of time |
| `interrupted` | `Config.Interrupt` returned true (dead, cuffed, pause menu...) |
| `busy` | Another game is already running |
| `invalid` | Unknown game name |
| `ui_not_ready` | The interface didn't load within 2 seconds |
| `too_fast` | Server export only: the pass was faster than the game allows |

An unknown game name, difficulty or setting prints a warning in the F8 console (or the server console) naming the resource that asked.

## Server export

The server picks the settings, the player's client plays exactly those, and the result comes back to the server. Only one game per player runs at a time.

```lua
local passed, reason = exports.bliss_minigames:play(source, 'lockpick', 'hard')
```

It returns `passed, reason` like the client exports. It also times the game: a pass faster than the game can really be played returns `false, 'too_fast'` and calls `ServerConfig.OnSuspicious(source, game, elapsedMs)` in `config.server.lua`. By default that prints a line in the console; put your own logging, kick or ban there. `ServerConfig.FloorSlack` (default 0.8) sets how close to the fastest possible time a pass may be.

If the resource that called the export stops during the game, the game ends as `cancelled`.

## Trusting results

A pass from a client export is a hint, not proof. A modified client can return `true` from any client export. Hand out items, money or access only from your server, after your own checks (is the player still there, is the door still locked, has someone else already looted it). Use the server export where you can.

```lua
-- Server
RegisterNetEvent('myheist:server:pickLock', function(doorId)
    local src = source
    local door = Doors[doorId]
    if not door or door.open or #(GetEntityCoords(GetPlayerPed(src)) - door.coords) > 2.0 then return end

    local passed = exports.bliss_minigames:play(src, 'lockpick', door.difficulty)
    if not passed or door.open then return end   -- re-check: someone may have opened it meanwhile
    door.open = true
    -- open the door
end)
```

## Difficulty

Presets live in `Config.Games` in `config.lua`. You can change them or add your own next to `easy`, `medium` and `hard`:

```lua
Config.Games.lockpick.expert = { pins = 6, sweetSpot = 5, wear = 110, timeMs = 50000 }
```

```lua
exports.bliss_minigames:play('lockpick', 'expert')
```

`Config.Limits` holds the allowed range of every setting, for presets and per-call changes alike. A value outside its range is clamped, so a game can never be impossible (no 0 pins, no zone wider than the bar, no time limit of 0). `Config.DefaultDifficulty` is used when no difficulty is given.

The skill check uses `Config.SkillCheck`: `zone` is the zone size in degrees and `speed` multiplies `degreesPerSecond`.

## Other settings

- `Config.Interrupt`: a function that returns `true` when the player can't play. It is checked before a game starts and every 250 ms during one; a running game ends as `interrupted`. The default covers death, cuffs, the pause menu and Qbox / QBCore death state. Add your own checks there.
- `Config.MaxGameMs`: games without their own timer end as `timeout` after this long (default 60 seconds). Timed games end at most 2 seconds after their own timer, even if the interface froze.
- `Config.Skills`: an optional skill bonus for the lockpick. If the named resource runs and has a `getBonus(key)` export (client) / `getBonus(source, key)` (server), `sweetSpotKey` widens the sweet spot and `wearKey` lowers the wear. A bonus never makes the lock harder. Set it to `false` to turn it off.
- `Config.Sounds`: GTA frontend sounds for a pin set, a hit, a miss, a pass and a fail. Set `Config.Sounds = false` to mute them.
- `Config.Scale` and `Config.Position`: the size of the games (1 is sized for 1080p and follows the screen size) and where they sit (`'bottom'`, `'center'` or `'top'`).
- Text: the strings are in `locales/en.json` and load through ox_lib, so the language follows the `ox:locale` convar or the player's ox_lib setting. To translate, copy `en.json` to e.g. `de.json`. In hints, `[E]` is drawn as a key.

## Test command

`/minigame <game> [difficulty]` plays a game and prints the result in chat; an unknown game name lists the games. It needs the ACE `command.minigame`:

```cfg
add_ace group.admin command.minigame allow
```

Set `Config.TestCommand = false` to remove it.

## Watching a game (spectator events)

Three local client events let another script show the game on a screen or hide prompts while it runs:

```lua
AddEventHandler('bliss_minigames:started', function(game) end)
AddEventHandler('bliss_minigames:progress', function(data) end)   -- { game, done, total, leftMs? }
AddEventHandler('bliss_minigames:finished', function(game, passed) end)
```

`finished` also fires when bliss_minigames itself stops mid-game.

## Moving from lib.skillCheck

Replace the call; the arguments are the same:

```lua
-- before
local passed = lib.skillCheck({ 'easy', 'medium' }, { 'e' })
-- after
local passed = exports.bliss_minigames:skillCheck({ 'easy', 'medium' }, { 'e' })
```

`lib.skillCheckActive()` and `lib.cancelSkillCheck()` become `exports.bliss_minigames:skillCheckActive()` and `exports.bliss_minigames:cancelSkillCheck()`. One difference: when a game is already running, it returns `false, 'busy'` instead of `nil`.

## Support

Questions, bugs and ideas: the [Bliss Assets Discord](https://discord.gg/ADaMHASTcR).

## Updating

When a newer version is out, the server console says so at start. Download it from https://github.com/Bliss-Roleplay/bliss_minigames/releases/latest, then:

1. Stop the server.
2. Replace the `bliss_minigames` folder with the new one.
3. Copy your changes from the old `config.lua` and `config.server.lua` into the new ones.
4. Start the server.

Release notes: https://github.com/Bliss-Roleplay/bliss_minigames/releases. To turn the check off, set `bliss:minigames:updateCheck false` in server.cfg.

## Build the interface

`web/dist` is prebuilt, so the resource runs as it is. The interface source is in `web/src`. To change it, install Node.js 20 or newer, then:

```sh
cd web
npm install
npm run build
```

`npm run dev` serves it in a browser while you work on it.

## License

GPL-3.0. Copyright (c) 2026 Bliss RP. See `LICENSE`.
