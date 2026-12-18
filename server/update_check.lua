-- Update check. The packager (scripts/package.mjs) adds this file to a release as server/update_check.lua
-- when release.json has "updates". It is not part of the resource's own source, so servers running the
-- unpackaged resource never run it.
--
-- Once at resource start it asks GitHub for the latest release of REPO and prints a short message in the
-- server console when that release is newer than the version in this resource's fxmanifest. It stays silent
-- when the resource is up to date, the server is offline, GitHub rate limits it or the answer is unexpected.
-- Turn it off by setting its convar (see GetConvar below) to false.
local REPO = 'Bliss-Roleplay/bliss_minigames'                  -- GitHub owner/repo whose latest release is the newest version
local DOWNLOAD_URL = 'https://github.com/Bliss-Roleplay/bliss_minigames/releases/latest'  -- where this edition's users get the new version
local CONFIG_FILES = 'config.lua and config.server.lua'  -- the config files this package has ("config.lua and config.server.lua"), or empty

local YELLOW = '^3'
local RESET = '^0'

-- "v1.2.3", "1.2.3" or "1.2.3-beta.1" -> major, minor, patch. A pre-release or build suffix is ignored, so
-- 1.2.3-beta counts as 1.2.3. Anything else (no three numbers) returns nil.
local function parseVersion(text)
    if type(text) ~= 'string' then return nil end
    local cleaned = text:gsub('^%s+', ''):gsub('^[vV]', '')
    local major, minor, patch, rest = cleaned:match('^(%d+)%.(%d+)%.(%d+)(.*)$')
    if not major then return nil end
    if rest ~= '' and not rest:match('^[-+]') then return nil end
    return { tonumber(major), tonumber(minor), tonumber(patch) }
end

-- True when `latest` is a higher version than `current` (major first, then minor, then patch).
local function isNewer(latest, current)
    local latestParts = parseVersion(latest)
    local currentParts = parseVersion(current)
    if not latestParts or not currentParts then return false end
    for index = 1, 3 do
        if latestParts[index] ~= currentParts[index] then
            return latestParts[index] > currentParts[index]
        end
    end
    return false
end

local function announce(resource, current, latest, tag)
    -- The tag comes from the web: only a plain tag name goes into the release notes link.
    local notes = tag:match('^[%w._+-]+$') and ('https://github.com/%s/releases/tag/%s'):format(REPO, tag)
        or ('https://github.com/%s/releases'):format(REPO)
    local steps = ('stop the server, replace the %s folder with the new one'):format(resource)
    if CONFIG_FILES ~= '' then
        local plural = CONFIG_FILES:find(' and ', 1, true) and 'ones' or 'one'
        steps = ('%s, copy your changes from the old %s into the new %s'):format(steps, CONFIG_FILES, plural)
    end
    local lines = {
        ('[%s] Update available: %s -> %s'):format(resource, current, latest),
        ('Download: %s'):format(DOWNLOAD_URL),
        ('To update: %s, then start the server.'):format(steps),
        ('Release notes: %s'):format(notes),
    }
    for _, line in ipairs(lines) do
        print(('%s%s%s'):format(YELLOW, line, RESET))
    end
end

local function checkForUpdate()
    local resource = GetCurrentResourceName()
    if GetConvar('bliss:minigames:updateCheck', 'true') == 'false' then return end
    local current = GetResourceMetadata(resource, 'version', 0)
    if not parseVersion(current) then return end

    PerformHttpRequest(('https://api.github.com/repos/%s/releases/latest'):format(REPO), function(status, body)
        if status ~= 200 or type(body) ~= 'string' then return end
        local decoded, release = pcall(json.decode, body)
        if not decoded or type(release) ~= 'table' or type(release.tag_name) ~= 'string' then return end
        if not isNewer(release.tag_name, current) then return end
        announce(resource, current, (release.tag_name:gsub('^[vV]', '')), release.tag_name)
    end, 'GET', '', {
        ['User-Agent'] = resource .. ' update check',
        ['Accept'] = 'application/vnd.github+json',
    })
end

checkForUpdate()
