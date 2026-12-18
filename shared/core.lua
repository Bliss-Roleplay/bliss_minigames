-- bliss_minigames / shared/core.lua (server + client)
-- The rules both sides share: settings from presets and overrides, the skill bonus, the fastest possible pass,
-- and the server's one-game-per-player service. No natives here, so tests run it in a plain Lua VM.

MinigamesCore = {}

-- Fixed rules the UI plays by. They are added to the settings sent to the UI and can't be overridden.
MinigamesCore.Rules = {
    lockpick   = { turnMs = 700 },    -- time a pin takes to turn fully at the sweet spot
    skillbar   = { zoneMin = 8 },     -- % of the bar before the zone can start (the needle starts at 0)
    skillcheck = { zoneMin = 120 },   -- degrees from the top before the zone can start (same as ox_lib)
}

-- Every reason a game can end with (passed is always false with one).
MinigamesCore.Reasons = {
    failed = true, cancelled = true, timeout = true, interrupted = true, busy = true, invalid = true,
    ui_not_ready = true, too_fast = true,
}

local function clamp(value, min, max) return math.max(min, math.min(max, value)) end

---A setting kept inside its limit, or nil when the value has the wrong type.
local function bounded(rule, value)
    if rule.keys then
        if type(value) ~= 'table' then return nil end
        local keys = {}
        for _, key in ipairs(value) do
            if type(key) == 'string' and key:match('^%w$') and #keys < 12 then keys[#keys + 1] = key:upper() end
        end
        return #keys > 0 and keys or nil
    end
    if rule.boolean then
        if type(value) ~= 'boolean' then return nil end
        return value
    end
    if type(value) ~= 'number' or value ~= value then return nil end   -- value ~= value: NaN
    local result = clamp(value, rule.min, rule.max)
    return rule.integer and math.floor(result + 0.5) or result
end

---Ring skill check stages from lib.skillCheck arguments.
---@param config table  Config
---@param difficulty string|table|nil  a name, { areaSize, speedMultiplier }, or a list of those
---@param inputs string[]?  keys to pick from
---@return table settings, string[] warnings
function MinigamesCore.skillCheck(config, difficulty, inputs)
    local cfg = config.SkillCheck
    local warnings = {}
    local list = type(difficulty) == 'table' and difficulty[1] ~= nil and difficulty or { difficulty or config.DefaultDifficulty }
    local stages = {}
    for index = 1, math.min(#list, cfg.maxStages) do
        local entry = list[index]
        if type(entry) == 'table' then
            stages[index] = {
                zone = clamp(tonumber(entry.areaSize) or 40, 5, 180),
                speed = clamp(tonumber(entry.speedMultiplier) or 1, 0.2, 5),
            }
        else
            local preset = cfg.presets[entry]
            if not preset then
                warnings[#warnings + 1] = ('unknown skillcheck difficulty "%s"'):format(tostring(entry))
                preset = cfg.presets[config.DefaultDifficulty] or cfg.presets.medium
            end
            stages[index] = { zone = preset.zone, speed = preset.speed }
        end
    end
    local keys = bounded({ keys = true }, type(inputs) == 'table' and inputs or cfg.keys) or { 'E' }
    return { stages = stages, keys = keys, degreesPerSecond = cfg.degreesPerSecond, zoneMin = MinigamesCore.Rules.skillcheck.zoneMin }, warnings
end

---Settings for one game: the preset, then the caller's overrides, each kept inside Config.Limits.
---@param config table  Config
---@param game string
---@param opts string|table|nil  a difficulty name, or { difficulty?, ...overrides } (skillcheck: { difficulty?, inputs? })
---@return table? settings  nil for an unknown game
---@return string[] warnings  for the console, naming what was ignored
function MinigamesCore.resolve(config, game, opts)
    if game == 'skillcheck' then
        if type(opts) == 'table' and (opts.difficulty ~= nil or opts.inputs ~= nil) then
            return MinigamesCore.skillCheck(config, opts.difficulty, opts.inputs)
        end
        return MinigamesCore.skillCheck(config, opts)
    end
    local presets = config.Games[game]
    local limits = config.Limits[game]
    if not presets or not limits then return nil, { ('unknown game "%s"'):format(tostring(game)) } end

    local warnings = {}
    local difficulty = type(opts) == 'string' and opts or type(opts) == 'table' and opts.difficulty or nil
    if difficulty ~= nil and not presets[difficulty] then
        warnings[#warnings + 1] = ('unknown %s difficulty "%s"'):format(game, tostring(difficulty))
    end
    local fallback = presets[config.DefaultDifficulty] or presets.medium or {}
    local preset = presets[difficulty] or fallback

    local settings = {}
    for key, rule in pairs(limits) do
        local resolved = bounded(rule, preset[key])
        if resolved == nil then resolved = bounded(rule, fallback[key]) end
        if resolved == nil then resolved = rule.keys and { 'E' } or (rule.boolean and false or rule.min) end
        settings[key] = resolved
    end
    if type(opts) == 'table' then
        for key, value in pairs(opts) do
            if key ~= 'difficulty' then
                local rule = limits[key]
                local result = rule and bounded(rule, value)
                if result ~= nil then
                    settings[key] = result
                else
                    warnings[#warnings + 1] = (rule and 'bad %s setting "%s"' or 'unknown %s setting "%s"'):format(game, tostring(key))
                end
            end
        end
    end
    for key, value in pairs(MinigamesCore.Rules[game] or {}) do settings[key] = value end
    return settings, warnings
end

---Lockpick settings with a skill bonus. A bonus only ever makes the lock easier.
---@param sweetBonus number  0.18 = sweet spot 18 % wider (capped at maxSweetSpot)
---@param wearBonus number  -0.15 = 15 % less wear
function MinigamesCore.applySkills(settings, sweetBonus, wearBonus, maxSweetSpot)
    local base = settings.sweetSpot
    settings.sweetSpot = math.max(base, math.min(maxSweetSpot, base * (1 + math.max(0, sweetBonus))))
    settings.wear = settings.wear * clamp(1 + wearBonus, 0.1, 1)
    return settings
end

---The fastest a player can pass with these settings, kept on the low side so a fast honest player always clears it.
---@return number ms
function MinigamesCore.minDurationMs(game, settings)
    if game == 'lockpick' then return settings.pins * settings.turnMs end
    if game == 'sequence' then return settings.length * 60 end
    local total = 0
    if game == 'skillbar' then
        -- Each hit sends the needle back to 0; the nearest zone starts at zoneMin %.
        for round = 0, settings.rounds - 1 do
            local speed = settings.speed * (1 + round * settings.speedRamp) * 100   -- % of the bar per second
            total = total + settings.zoneMin / speed * 1000
        end
    elseif game == 'skillcheck' then
        for _, stage in ipairs(settings.stages) do
            total = total + settings.zoneMin / (settings.degreesPerSecond * stage.speed) * 1000
        end
    end
    return total
end

---The server's games: one per player, claimed before the client is asked.
---@param deps { config: table, now: fun(): number, slack: number, awaitClient: fun(src, game, settings): boolean, string?,
---  adjust?: fun(src, game, settings): table, warn: fun(text: string, caller: string?), suspicious: fun(src, game, elapsedMs) }
function MinigamesCore.createService(deps)
    local claims = {}   -- [src] = { caller } of the running game
    local service = {}

    ---Forgets a player's game (they left: server ids are reused).
    function service.drop(src) claims[src] = nil end
    function service.isBusy(src) return claims[src] ~= nil end

    ---Players whose game was started by this resource.
    function service.playersOf(resource)
        local players = {}
        for src, claim in pairs(claims) do
            if claim.caller == resource then players[#players + 1] = src end
        end
        return players
    end

    ---@return boolean passed, string? reason
    function service.play(src, game, opts, caller)
        if claims[src] then return false, 'busy' end
        local claim = { caller = caller }
        claims[src] = claim
        local settings, warnings = MinigamesCore.resolve(deps.config, game, opts)
        for _, text in ipairs(warnings) do deps.warn(text, caller) end
        if not settings then
            claims[src] = nil
            return false, 'invalid'
        end
        if deps.adjust then settings = deps.adjust(src, game, settings) end

        local startedAt = deps.now()
        local ok, passed, reason = pcall(deps.awaitClient, src, game, settings)
        if claims[src] ~= claim then return false, 'cancelled' end   -- the player left while playing
        claims[src] = nil
        if not ok then return false, 'cancelled' end
        if passed ~= true then
            return false, (MinigamesCore.Reasons[reason] and reason ~= 'too_fast') and reason or 'failed'
        end
        local elapsedMs = deps.now() - startedAt
        if elapsedMs < MinigamesCore.minDurationMs(game, settings) * deps.slack then
            pcall(deps.suspicious, src, game, elapsedMs)   -- a broken hook never turns this into a pass
            return false, 'too_fast'
        end
        return true
    end

    return service
end
