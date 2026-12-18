-- bliss_minigames / config.lua (shared: downloaded by every client, so no cheat thresholds here)
-- Difficulty presets per game. Callers pass a difficulty name, or { difficulty?, ...overrides }.
-- A minigame only says whether the player did well: the server that asked still decides the outcome.

Config = {}

Config.Games = {
    -- Turn the pick (mouse or A / D) to find the sweet spot, hold E / Space to turn the lock. Forcing it off the
    -- spot wears the pick down; it breaks at 0. One lock turn per pin.
    -- sweetSpot: half-width in degrees where the lock turns fully. wear: pick health (of 100) lost per second forced.
    lockpick = {
        easy   = { pins = 2, sweetSpot = 14, wear = 45, timeMs = 40000 },
        medium = { pins = 3, sweetSpot = 10, wear = 60, timeMs = 40000 },
        hard   = { pins = 4, sweetSpot = 7,  wear = 80, timeMs = 45000 },
    },
    -- Stop the needle inside the zone with E / Space. zone: % of the bar. speed: bar widths per second.
    -- speedRamp: extra speed per round hit (0.12 = 12 % faster each round). misses: misses allowed.
    skillbar = {
        easy   = { rounds = 3, zone = 18, speed = 0.7, speedRamp = 0.12, misses = 1 },
        medium = { rounds = 4, zone = 13, speed = 0.9, speedRamp = 0.12, misses = 1 },
        hard   = { rounds = 5, zone = 9,  speed = 1.2, speedRamp = 0.12, misses = 0 },
    },
    -- Press the shown keys in order before the timer runs out. One wrong key fails. keys: letters / digits to pick from.
    sequence = {
        easy   = { length = 5, timeMs = 7000, keys = { 'W', 'A', 'S', 'D' } },
        medium = { length = 7, timeMs = 7000, keys = { 'W', 'A', 'S', 'D', 'E' } },
        hard   = { length = 9, timeMs = 7000, keys = { 'W', 'A', 'S', 'D', 'E', 'Q' } },
    },
}

-- Allowed range of every setting, for presets and per-call overrides alike. Values outside are clamped;
-- a key that is not listed here is ignored with a console warning naming the calling resource.
-- keys = true: a list of single letters or digits. boolean = true: true or false.
Config.Limits = {
    lockpick = {
        pins      = { min = 1, max = 8, integer = true },
        sweetSpot = { min = 2, max = 45 },
        wear      = { min = 5, max = 300 },
        timeMs    = { min = 3000, max = 60000, integer = true },
    },
    skillbar = {
        rounds    = { min = 1, max = 12, integer = true },
        zone      = { min = 3, max = 50 },
        speed     = { min = 0.2, max = 3 },
        speedRamp = { min = 0, max = 0.5 },
        misses    = { min = 0, max = 10, integer = true },
    },
    sequence = {
        length = { min = 2, max = 20, integer = true },
        timeMs = { min = 1000, max = 30000, integer = true },
        keys   = { keys = true },
    },
}

-- Ring skill check: exports.bliss_minigames:skillCheck(difficulty, inputs) takes the arguments of lib.skillCheck
-- (a name, { areaSize, speedMultiplier }, or a list of those, and the keys to pick from). Any miss fails.
-- The presets and needle speed match ox_lib. zone: degrees of the ring. speed: multiplier of degreesPerSecond.
Config.SkillCheck = {
    degreesPerSecond = 180,
    keys = { 'E' },
    maxStages = 20,
    presets = {
        easy   = { zone = 50, speed = 1.0 },
        medium = { zone = 40, speed = 1.5 },
        hard   = { zone = 25, speed = 1.75 },
    },
}

Config.DefaultDifficulty = 'medium'

-- A game without its own timer (skill bar, skill check) ends as 'timeout' after this long.
Config.MaxGameMs = 60000

-- Returns true when the player can't play now: a running game ends as 'interrupted', and a new one is refused.
-- Checked every 250 ms while a game runs. Add your framework's own states here.
Config.Interrupt = function()
    local ped = PlayerPedId()
    return IsEntityDead(ped) or IsPedCuffed(ped) or IsPauseMenuActive()
        or LocalPlayer.state.isdead == true   -- Qbox / QBCore death metadata
end

-- Skill bonus (optional): read from this resource's getBonus(key) export when it runs. A bonus only ever helps:
-- sweetSpotKey widens the sweet spot (0.18 = 18 % wider, never past maxSweetSpot), wearKey lowers the wear
-- (-0.15 = 15 % less). Set Config.Skills = false to turn it off.
Config.Skills = { resource = 'bliss_skills', sweetSpotKey = 'lockpickSweetSpotBonus', wearKey = 'lockpickBreakMult', maxSweetSpot = 35 }

-- GTA frontend sounds (no files needed). Set Config.Sounds = false to mute every game.
Config.Sounds = {
    pinSet  = { name = 'SELECT',             set = 'HUD_FRONTEND_DEFAULT_SOUNDSET' },
    hit     = { name = 'NAV_UP_DOWN',        set = 'HUD_FRONTEND_DEFAULT_SOUNDSET' },
    miss    = { name = 'ERROR',              set = 'HUD_FRONTEND_DEFAULT_SOUNDSET' },
    pass    = { name = 'CHECKPOINT_PERFECT', set = 'HUD_MINI_GAME_SOUNDSET' },
    fail    = { name = 'CHECKPOINT_MISSED',  set = 'HUD_MINI_GAME_SOUNDSET' },
}

-- Size of the games (1 = designed for 1080p, scales with the screen) and where they sit: 'bottom', 'center' or 'top'.
Config.Scale = 1
Config.Position = 'bottom'

-- /minigame <game> [difficulty]: try a game (ACE command.minigame); an unknown name lists the games. false turns it off.
Config.TestCommand = 'minigame'
