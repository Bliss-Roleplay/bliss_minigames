-- bliss_minigames / server/main.lua
-- play(source, game, opts) from the server: the server picks the settings, the player's client plays exactly
-- those, and a pass faster than the game allows is refused as 'too_fast'. One game per player at a time.

---A skill bonus from the optional skills resource, 0 when it isn't running.
local function readBonus(src, key)
    local skills = Config.Skills
    if not skills or not key or GetResourceState(skills.resource) ~= 'started' then return 0 end
    local ok, value = pcall(function() return exports[skills.resource]:getBonus(src, key) end)
    return ok and type(value) == 'number' and value or 0
end

local service = MinigamesCore.createService({
    config = Config,
    now = GetGameTimer,
    slack = ServerConfig.FloorSlack,
    warn = function(text, caller)
        print(('[%s] %s (from %s)'):format(cache.resource, text, caller or 'unknown'))
    end,
    adjust = function(src, game, settings)
        if game ~= 'lockpick' or not Config.Skills then return settings end
        local skills = Config.Skills
        return MinigamesCore.applySkills(settings, readBonus(src, skills.sweetSpotKey), readBonus(src, skills.wearKey), skills.maxSweetSpot)
    end,
    awaitClient = function(src, game, settings)
        return lib.callback.await('bliss_minigames:client:play', src, game, settings)
    end,
    suspicious = function(src, game, elapsedMs) ServerConfig.OnSuspicious(src, game, elapsedMs) end,
})

---@param src number  player server id
---@param game string  a game in Config.Games, or 'skillcheck'
---@param opts? string|table  a difficulty name, or { difficulty?, ...overrides }
---@return boolean passed, string? reason
local function play(src, game, opts)
    src = tonumber(src)
    if not src or not DoesPlayerExist(src) then return false, 'invalid' end
    return service.play(src, game, opts, GetInvokingResource())
end

AddEventHandler('playerDropped', function()
    service.drop(source)
end)

-- A resource that stops mid-game can't use the result: end those games.
AddEventHandler('onResourceStop', function(resource)
    for _, src in ipairs(service.playersOf(resource)) do
        TriggerClientEvent('bliss_minigames:client:cancel', src)
    end
end)

if Config.TestCommand then
    RegisterCommand(Config.TestCommand, function(src, args)
        if src <= 0 then return print(('[%s] /%s works in game only'):format(cache.resource, Config.TestCommand)) end
        TriggerClientEvent('bliss_minigames:client:test', src, tostring(args[1] or 'lockpick'):lower(), args[2])
    end, true)
end


Minigames = Minigames or {}
Minigames.serverPlay = play
