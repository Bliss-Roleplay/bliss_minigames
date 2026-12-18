-- bliss_minigames / client/exports.lua
-- Every export returns passed, reason (reason only when passed is false).

exports('play', Minigames.play)                 -- (game, opts?)
exports('playAsync', Minigames.playAsync)       -- (game, opts?, callback(passed, reason)): doesn't block
exports('lockpick', function(opts) return Minigames.play('lockpick', opts) end)
exports('skillbar', function(opts) return Minigames.play('skillbar', opts) end)
exports('sequence', function(opts) return Minigames.play('sequence', opts) end)
exports('skillCheck', Minigames.skillCheck)     -- (difficulty, inputs) like lib.skillCheck
exports('isActive', Minigames.isActive)
exports('cancel', Minigames.cancel)
-- ox_lib names, for scripts moving from lib.skillCheck.
exports('skillCheckActive', Minigames.isActive)
exports('cancelSkillCheck', Minigames.cancel)
