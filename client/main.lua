-- bliss_minigames / client/main.lua
-- One game at a time. play() blocks the calling thread until the player passes, fails or gives up (Esc):
--   local passed, reason = exports.bliss_minigames:play('lockpick', 'hard')
--   local passed, reason = exports.bliss_minigames:play('skillbar', { rounds = 2 })   -- default difficulty + overrides
-- The result is client input only: whoever rewards it checks on the server (or uses the server export).
-- Local events for spectators (bliss_screens mirrors the game on a screen):
--   bliss_minigames:started (game)   bliss_minigames:progress ({ game, done, total, leftMs? })   bliss_minigames:finished (game, passed)

local GetGameTimer, DisableControlAction, IsDisabledControlPressed, Wait = GetGameTimer, DisableControlAction, IsDisabledControlPressed, Wait

local MOUSE_GAMES = {
    lockpick = true,
}

local active          -- promise of the running game, until run() has cleaned up after it
local settledGame     -- the promise already given its result (active stays set until cleanup)
local current         -- name of the running game
local caller          -- resource that started it ('server' for the server export)
local gameId = 0      -- the UI echoes it, so a late message from an old game can't end a new one
local starting = false
local uiReady = false
local stopping = false
local pauseBlocked = false

---Functions from other resources arrive as tables with __call.
local function callable(value)

    if type(value) == 'function' then return true end
    local meta = type(value) == 'table' and getmetatable(value)
    return meta and meta.__call ~= nil or false
end


local function interrupted()
    if not callable(Config.Interrupt) then return false end
    local ok, result = pcall(Config.Interrupt)
    return ok and result and true or false   -- a broken hook never blocks the game
end

local function warnCaller(text, from)
    print(('[%s] %s (from %s)'):format(cache.resource, text, from or cache.resource))
end

---Keeps Esc (and P) from opening the pause menu right after the UI lets go, until the key is up (500 ms at most).
local function blockPauseMenu()
    if pauseBlocked then return end
    pauseBlocked = true
    CreateThread(function()
        local startedAt = GetGameTimer()
        local elapsed

        repeat
            DisableControlAction(0, 199, true)
            DisableControlAction(0, 200, true)
            Wait(0)
            elapsed = GetGameTimer() - startedAt
        until elapsed >= 500 or (elapsed >= 100 and not IsDisabledControlPressed(0, 200))
        pauseBlocked = false
    end)
end

---Ends the running game with this result.
local function settle(passed, reason)
    local game = active
    if not game or settledGame == game then return end
    settledGame = game
    game:resolve({ passed = passed == true, reason = not passed and (reason or 'failed') or nil })
end

---Ends the running game from Lua (timeout, interrupt, cancel): the UI shows why and lets go.
local function stop(reason)
    if not active or settledGame == active then return end
    SendNUIMessage({ action = 'stop', data = { id = gameId, reason = reason } })
    settle(false, reason)
end

---Starts a game in the UI and blocks until it ends.
---@return boolean passed, string? reason
local function run(game, settings, from)
    if active or starting then return false, 'busy' end
    if interrupted() then return false, 'interrupted' end
    if not uiReady then
        starting = true
        local readyBy = GetGameTimer() + 2000
        while not uiReady and GetGameTimer() < readyBy do Wait(50) end
        starting = false
        if not uiReady then return false, 'ui_not_ready' end
        if active or interrupted() then return false, active and 'busy' or 'interrupted' end
    end

    local thisGame = promise.new()
    gameId = gameId + 1
    active, current, caller = thisGame, game, from
    TriggerEvent('bliss_minigames:started', game)
    SetNuiFocus(true, MOUSE_GAMES[game] == true)
    SendNUIMessage({ action = 'start', data = { id = gameId, game = game, settings = settings } })

    -- Watchdog: a game never outlives its own timer by more than 2 s, and stops when the player can't play.
    local ownTimerMs = settings.timeMs or (settings.durationMs and settings.durationMs + (settings.igniteMs or 0))
    local endsAt = GetGameTimer() + (ownTimerMs and ownTimerMs + 2000 or Config.MaxGameMs)
    CreateThread(function()
        while active == thisGame and settledGame ~= thisGame do
            Wait(250)
            if active ~= thisGame or settledGame == thisGame then break end
            if GetGameTimer() >= endsAt then stop('timeout') elseif interrupted() then stop('interrupted') end
        end
    end)

    local result = Citizen.Await(thisGame)
    active, current, caller = nil, nil, nil
    if stopping then return false, 'cancelled' end   -- onResourceStop already let go and told spectators
    SetNuiFocus(false, false)
    TriggerEvent('bliss_minigames:finished', game, result.passed)
    blockPauseMenu()
    return result.passed, result.reason
end

---Ring skill check with the arguments of lib.skillCheck (see Config.SkillCheck).
local function skillCheckFrom(from, difficulty, inputs)
    local settings, warnings = MinigamesCore.skillCheck(Config, difficulty, inputs)
    for _, text in ipairs(warnings) do warnCaller(text, from) end
    return run('skillcheck', settings, from)
end

---A skill bonus from the optional skills resource, 0 when it isn't running.
local function readBonus(key)
    local skills = Config.Skills
    if not skills or not key or GetResourceState(skills.resource) ~= 'started' then return 0 end
    local ok, value = pcall(function() return exports[skills.resource]:getBonus(key) end)
    return ok and type(value) == 'number' and value or 0
end

local function playFrom(from, game, opts)
    local settings, warnings = MinigamesCore.resolve(Config, game, opts)
    for _, text in ipairs(warnings) do warnCaller(text, from) end
    if not settings then return false, 'invalid' end
    if game == 'lockpick' and Config.Skills then
        local skills = Config.Skills
        settings = MinigamesCore.applySkills(settings, readBonus(skills.sweetSpotKey), readBonus(skills.wearKey), skills.maxSweetSpot)
    end
    return run(game, settings, from)
end

---@param game string  a game in Config.Games, or 'skillcheck'
---@param opts? string|table  a difficulty name, or { difficulty?, ...overrides }
---@return boolean passed, string? reason
local function play(game, opts)
    return playFrom(GetInvokingResource(), game, opts)
end

---@param difficulty string|table|nil  'easy'|'medium'|'hard', { areaSize, speedMultiplier }, or a list of those
---@param inputs string[]?  keys to pick from
---@return boolean passed, string? reason
local function skillCheck(difficulty, inputs)
    return skillCheckFrom(GetInvokingResource(), difficulty, inputs)
end

---play() for callers that can't wait: callback(passed, reason) runs when the game ends.
local function playAsync(game, opts, callback)
    local from = GetInvokingResource()
    CreateThread(function()
        local passed, reason = playFrom(from, game, opts)
        if callable(callback) then pcall(callback, passed, reason) end
    end)
end

-- ─── UI ──────────────────────────────────────────────────────
RegisterNUICallback('ready', function(_, cb)
    uiReady = true
    cb({ locales = lib.getLocales(), scale = Config.Scale, position = Config.Position })
end)

-- ox_lib reloads the strings when the player picks another language.
AddEventHandler('ox_lib:setLocale', function()
    SetTimeout(0, function() SendNUIMessage({ action = 'locales', data = lib.getLocales() }) end)
end)

RegisterNUICallback('progress', function(body, cb)
    cb(true)
    if not current or settledGame == active or type(body) ~= 'table' or body.id ~= gameId then return end
    TriggerEvent('bliss_minigames:progress', {
        game = current, done = math.tointeger(body.done) or 0, total = math.tointeger(body.total) or 0,
        leftMs = math.tointeger(body.leftMs),
    })
end)

-- The UI shows the result for a moment by itself: the caller gets it now.
RegisterNUICallback('finish', function(body, cb)
    cb(true)
    if type(body) ~= 'table' or body.id ~= gameId then return end
    local reason = body.reason
    if reason ~= 'failed' and reason ~= 'cancelled' and reason ~= 'timeout' then reason = 'failed' end
    settle(body.passed == true, reason)
end)

RegisterNUICallback('sound', function(body, cb)
    cb(true)
    local sound = Config.Sounds and type(body) == 'table' and Config.Sounds[body.name]
    if type(sound) == 'table' then PlaySoundFrontend(-1, sound.name, sound.set, true) end
end)

-- ─── Server export ───────────────────────────────────────────
-- The server resolved the settings; play exactly those.
lib.callback.register('bliss_minigames:client:play', function(game, settings)
    if type(settings) ~= 'table' or not (Config.Games[game] or game == 'skillcheck') then return false, 'invalid' end
    return run(game, settings, 'server')
end)

-- The server-side resource that asked for the game stopped.
RegisterNetEvent('bliss_minigames:client:cancel', function()
    if caller == 'server' then stop('cancelled') end
end)

if Config.TestCommand then
    local games = { 'skillcheck' }
    for name in pairs(Config.Games) do games[#games + 1] = name end
    table.sort(games)
    local gameList = table.concat(games, '|')

    RegisterNetEvent('bliss_minigames:client:test', function(game, difficulty)
        local passed, reason = playFrom(cache.resource, game, difficulty)
        local text = passed and locale('test_passed', game)
            or reason == 'invalid' and locale('test_usage', Config.TestCommand, gameList)
            or locale('test_failed', game, locale('reason_' .. tostring(reason)))
        TriggerEvent('chat:addMessage', { args = { 'Minigame', text } })
    end)
end

-- ─── Resource stops ──────────────────────────────────────────
AddEventHandler('onResourceStop', function(resource)
    if not active or settledGame == active then return end
    if resource == cache.resource then
        -- Let go of the mouse and tell spectators (prompts, screens), or they stay stuck.
        stopping = true
        SetNuiFocus(false, false)
        TriggerEvent('bliss_minigames:finished', current, false)
        settle(false, 'cancelled')
    elseif resource == caller then
        stop('cancelled')
    end
end)

Minigames = Minigames or {}
Minigames.play = play
Minigames.playAsync = playAsync
Minigames.skillCheck = skillCheck
function Minigames.isActive() return active ~= nil or starting end
function Minigames.cancel() stop('cancelled') end
