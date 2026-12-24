// Metro configuration.
//
// Folders that are not part of the app bundle are excluded from Metro's file crawl:
// - `_legacy_web/`      the pre-migration web source, kept only until it is fully ported/removed;
// - `design-references/` PNG mock-ups (large, and some Windows setups fail to `readlink` the folder);
// - `docs/`             Markdown only.
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

const ignored = [/[\\/]_legacy_web([\\/].*)?$/, /[\\/]design-references([\\/].*)?$/, /[\\/]docs([\\/].*)?$/]
const existing = config.resolver.blockList
config.resolver.blockList = [...(Array.isArray(existing) ? existing : existing ? [existing] : []), ...ignored]

module.exports = config
