fx_version 'cerulean'
game 'gta5'
lua54 'yes'
use_experimental_fxv2_oal 'yes'

name 'bliss_minigames'
author 'Bliss RP'
description 'Minigames for locks, heists and jobs, with client and server exports.'

dependencies {
    'ox_lib',
}

ox_lib 'locale'   -- loads locales/<language>.json (ox:locale convar, or the player's ox_lib setting)

shared_scripts {
    '@ox_lib/init.lua',
    'config.lua',
    'shared/core.lua',
}

server_scripts {
    'config.server.lua',
    'server/main.lua',
    'server/exports.lua',
    'server/update_check.lua',
}

client_scripts {
    'client/main.lua',
    'client/exports.lua',
}

ui_page 'web/dist/index.html'

files {
    'web/dist/index.html',
    'web/dist/assets/*',
    'locales/*.json',
}
version '1.0.2'

escrow_ignore {
    'config.lua',
    'config.server.lua',
    'locales/*.lua',
}
