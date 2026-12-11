#!/usr/bin/env node

import { assign, parse, stringify, moveComments } from 'comment-json'
import {
  existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync,
  renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

export const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const schema = 'https://opencode.ai/config.json'
const propertyComments = ['before', 'after-prop', 'after-colon', 'after-value', 'after']

function isObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]'
}

function expandPath(value, home) {
  if (value === '~') return resolve(home)
  return resolve(value.startsWith('~/') ? join(home, value.slice(2)) : value)
}

export function configDirectory(env = process.env) {
  const home = env.HOME || env.USERPROFILE || homedir()
  if (env.OPENCODE_CONFIG_DIR) return expandPath(env.OPENCODE_CONFIG_DIR, home)
  if (env.XDG_CONFIG_HOME) return join(expandPath(env.XDG_CONFIG_HOME, home), 'opencode')
  return join(home, '.config', 'opencode')
}

export function configFile(explicit, env = process.env) {
  if (explicit) {
    const path = expandPath(explicit, env.HOME || env.USERPROFILE || homedir())
    if (!/\.jsonc?$/.test(path) || /^(?:tui|cli|service)\.jsonc?$/.test(basename(path))) {
      throw new Error('--config must name an OpenCode server JSON/JSONC config, not a terminal/service config')
    }
    return path
  }
  const directory = configDirectory(env)
  const existing = ['opencode.json', 'opencode.jsonc']
    .map(name => join(directory, name))
    .filter(path => existsSync(path))
  if (existing.length > 1) {
    throw new Error('Both opencode.json and opencode.jsonc exist; choose one with --config and review registrations in the other')
  }
  return existing[0] || join(directory, 'opencode.jsonc')
}

function canonical(path) {
  try { return realpathSync(path) } catch { return resolve(path) }
}

function matches(entry, configPath, root = workspace) {
  const spec = typeof entry === 'string' ? entry
    : Array.isArray(entry) ? entry[0] : entry?.package
  if (typeof spec !== 'string') return false
  let path
  try {
    if (spec.startsWith('file:')) path = fileURLToPath(spec)
    else if (isAbsolute(spec) || spec.startsWith('.')) path = resolve(dirname(configPath), spec)
    else if (spec.startsWith('~/')) path = expandPath(spec, homedir())
    else return false // Never treat an npm package name as this checkout.
  } catch { return false }
  return ['', 'dist/index.js', 'dist/tui.tsx']
    .some(suffix => canonical(path) === canonical(join(root, suffix)))
}

function movePropertyComments(source, target, from, to) {
  for (const where of propertyComments) {
    moveComments(source, target, { where, key: from }, { where, key: to })
  }
}

function nativeEntry(entry) {
  if (typeof entry === 'string' || (isObject(entry) && typeof entry.package === 'string')) {
    return entry
  }
  if (Array.isArray(entry) && entry.length === 2 &&
      typeof entry[0] === 'string' && isObject(entry[1])) {
    const result = { package: entry[0], options: entry[1] }
    movePropertyComments(entry, result, '0', 'package')
    movePropertyComments(entry, result, '1', 'options')
    return result
  }
  throw new Error('Unsupported plugin entry; migrate it manually before installing (no file changed)')
}

function validate(config) {
  if (!isObject(config)) throw new Error('OpenCode configuration must be an object')
  for (const key of ['plugins', 'plugin']) {
    if (Object.hasOwn(config, key) && !Array.isArray(config[key])) {
      throw new Error(`config.${key} must be an array (no file changed)`)
    }
  }
}

// Mutates CommentArrays in place so unrelated entry comments survive removals.
export function updateRegistration(config, action, configPath) {
  validate(config)
  if (action === 'uninstall') {
    let changed = false
    for (const entries of [config.plugins, config.plugin]) {
      if (!entries) continue
      for (let index = entries.length - 1; index >= 0; index--) {
        if (matches(entries[index], configPath)) {
          entries.splice(index, 1)
          changed = true
        }
      }
    }
    return changed
  }
  if (action !== 'install') throw new Error(`Unknown action: ${action}`)

  if (config.plugin?.length && config.plugins !== undefined) {
    throw new Error('Both plugin and plugins are present with legacy entries; reconcile the lists before installing (no file changed)')
  }
  let changed = false
  if (config.plugin && (!config.plugins || config.plugin.length)) {
    // Validate all entries before changing the parsed config. This only converts
    // registration syntax, not the implementation of any other V1 plugin.
    const converted = config.plugin.map(nativeEntry)
    for (let index = 0; index < converted.length; index++) config.plugin[index] = converted[index]
    config.plugins = config.plugin
    movePropertyComments(config, config, 'plugin', 'plugins')
    delete config.plugin
    changed = true
  }
  if (!config.plugins) {
    config.plugins = []
    changed = true
  }

  const indexes = []
  for (let index = 0; index < config.plugins.length; index++) {
    if (matches(config.plugins[index], configPath)) indexes.push(index)
  }
  if (!indexes.length) {
    config.plugins.push(workspace)
    return true
  }

  const entries = indexes.map(index => nativeEntry(config.plugins[index]))
  const withOptions = entries.filter(entry => isObject(entry) && Object.hasOwn(entry, 'options'))
  if (withOptions.length > 1) {
    const plain = value => JSON.parse(JSON.stringify(value))
    if (!withOptions.every(entry => isDeepStrictEqual(
      plain(entry.options), plain(withOptions[0].options),
    ))) {
      throw new Error('Duplicate registrations have different options; reconcile them before installing (no file changed)')
    }
  }
  // Keep the first registration's position, and retain an explicit options object.
  const selected = withOptions[0] || entries.find(isObject) || workspace
  const replacement = isObject(selected)
    ? assign(assign({}, selected), { package: workspace })
    : workspace
  const first = indexes[0]
  if (!isDeepStrictEqual(config.plugins[first], replacement)) {
    config.plugins[first] = replacement
    changed = true
  }
  for (const index of indexes.slice(1).reverse()) {
    config.plugins.splice(index, 1)
    changed = true
  }
  return changed
}

function writeConfig(path, original, config) {
  // Follow an existing symlink rather than replacing the user's symlink.
  const target = existsSync(path) ? realpathSync(path) : path
  if (!existsSync(path)) {
    try {
      if (lstatSync(path).isSymbolicLink()) throw new Error('Refusing to replace a dangling config symlink')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
  const temporary = join(dirname(target), `.${basename(target)}.${randomUUID()}.tmp`)
  const mode = original === undefined ? 0o600 : statSync(target).mode & 0o777
  try {
    writeFileSync(temporary, stringify(config, null, 2) + '\n', { mode, flag: 'wx' })
    const current = existsSync(target) ? readFileSync(target, 'utf8') : undefined
    if (current !== original) throw new Error('Configuration changed during registration; retry after reviewing it')
    renameSync(temporary, target)
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary)
  }
}

export function register(action, path) {
  const original = existsSync(path) ? readFileSync(path, 'utf8') : undefined
  if (original === undefined && action === 'uninstall') return false
  const config = original === undefined ? { $schema: schema } : parse(original)
  const changed = updateRegistration(config, action, path)
  if (changed) writeConfig(path, original, config)
  return changed
}

function packageName(directory) {
  try {
    const name = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')).name
    return typeof name === 'string' ? name : undefined
  } catch { return undefined }
}

// Read-only loading-hazard checks. They never modify files and never fail registration.
export function diagnostics(configPath, root = workspace, env = process.env) {
  const warnings = []
  const name = packageName(root)
  const configDirs = [...new Set([dirname(configPath), configDirectory(env)])]

  // Copies under a plugin discovery directory load alongside this checkout.
  if (name) {
    for (const dir of configDirs) {
      const discovery = join(dir, 'plugins')
      if (!existsSync(discovery)) continue
      for (const entry of readdirSync(discovery)) {
        const path = join(discovery, entry)
        if (canonical(path) === canonical(root)) continue
        if (packageName(path) === name) {
          warnings.push(`Another copy of ${name} is autodiscovered at ${path}; OpenCode loads it alongside this checkout. If it is stale, move it outside ${discovery}.`)
        }
      }
    }
  }

  // Legacy terminal registrations are ignored by V2 but mislead troubleshooting.
  for (const dir of configDirs) {
    const tui = join(dir, 'tui.json')
    if (!existsSync(tui)) continue
    let legacy
    try { legacy = parse(readFileSync(tui, 'utf8')) } catch { continue }
    const entries = [
      ...(Array.isArray(legacy?.plugin) ? legacy.plugin : []),
      ...(Array.isArray(legacy?.plugins) ? legacy.plugins : []),
    ]
    if (entries.some(entry => matches(entry, tui, root))) {
      warnings.push(`Legacy ${tui} still registers this checkout; V2 loads plugins from server config only. Remove those entries or archive the file.`)
    }
  }

  // A long-running service may still watch a build artifact the exports no longer use.
  if (existsSync(join(root, 'dist/index.js'))) {
    try {
      const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
      const entrypoints = JSON.stringify({ main: manifest.main, exports: manifest.exports })
      if (!entrypoints.includes('dist/')) {
        warnings.push(`Stale ${join(root, 'dist/index.js')} is not referenced by package.json. A service started before the entrypoints changed may still load it; restart the service to re-resolve.`)
      }
    } catch { /* Unreadable manifest is not a registration problem. */ }
  }
  return warnings
}

export function run(args) {
  const [action, ...options] = args
  if (action === '--help' || action === '-h') {
    console.log('Usage: node scripts/plugin-config.mjs install|uninstall [--config FILE]\n       node scripts/plugin-config.mjs inline')
    return
  }
  if (action === 'inline' && options.length === 0) {
    console.log(JSON.stringify({ $schema: schema, plugins: [workspace] }))
    return
  }
  if (!['install', 'uninstall'].includes(action) ||
      (options.length !== 0 && (options.length !== 2 || options[0] !== '--config' || !options[1]))) {
    throw new Error('Expected install|uninstall [--config FILE], or inline; use --help')
  }
  const path = configFile(options[1])
  const changed = register(action, path)
  console.log(`${changed ? 'Updated' : 'Unchanged'}: ${path}`)
  console.log(`${action === 'install' ? 'Registered' : 'Unregistered'} checkout: ${workspace}`)
  console.log('One server config entry controls both server and TUI. Config reloads automatically; use /reload if needed.')
  if (action === 'uninstall') {
    console.log('Checkout, dependencies, credentials, and terminal config files were retained.')
    console.log('Autodiscovered checkouts must also be moved outside plugin discovery or explicitly disabled.')
  }
  for (const warning of diagnostics(path)) console.log(`Warning: ${warning}`)
  if (changed) {
    console.log('A running background service can cache previous plugin entrypoints; if loading does not pick up the change, run `opencode service restart`.')
  }
}

if (process.argv[1] && canonical(process.argv[1]) === canonical(fileURLToPath(import.meta.url))) {
  try { run(process.argv.slice(2)) } catch (error) {
    console.error(`Plugin registration failed: ${error.message}`)
    process.exitCode = 1
  }
}
