-- bliss_minigames / config.server.lua (server only: never sent to clients)
-- Settings for the server export play(source, game, opts).

ServerConfig = {}

-- A pass faster than (fastest possible time x FloorSlack) is refused as 'too_fast'. The fastest time is already
-- generous, so keep this at or below 1.
ServerConfig.FloorSlack = 0.8

-- Called for every pass refused as 'too_fast'. Kick, ban or log here with your own tools.
ServerConfig.OnSuspicious = function(src, game, elapsedMs)
    print(('[%s] too fast %s pass from player %s (%d ms)'):format(GetCurrentResourceName(), game, src, elapsedMs))
end
