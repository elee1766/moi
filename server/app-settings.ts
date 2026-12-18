import Conf from 'conf'
import { join } from 'node:path'

import type { AppSettings } from '@/lib/types'

import { DATA_DIR } from './data-dir'

// App-wide user settings, stored as `settings.json` in Moi's data dir next to
// the workspace registry. Backed by `conf`: atomic writes, per-key JSON-schema
// validation, and migrations when the settings shape evolves. Adding a key
// means extending `AppSettings` (lib/types.ts) and the schema here — with a
// default, so GET /api/settings always returns a complete object — plus
// `API_UPDATABLE` if clients may change it.

export type AppSettingsPatch = Partial<AppSettings>

// Whitelist of fields the API may update. Type validation is NOT duplicated
// here — `saveAppSettings` validates the merged store against the conf schema
// before anything is written, so a bad value throws with nothing persisted.
const API_UPDATABLE = [
  'autoUpdateSkills',
  'showOnboarding'
] as const satisfies readonly (keyof AppSettings)[]

// Pick the API-updatable fields out of an untrusted body; unknown keys are
// dropped. Values are intentionally unchecked — the conf schema rejects wrong
// types when the patch is saved.
export function pickAppSettingsPatch(body: Record<string, unknown>): AppSettingsPatch {
  const picked: Record<string, unknown> = {}
  for (const key of API_UPDATABLE) {
    if (body[key] !== undefined) picked[key] = body[key]
  }
  // Not yet schema-validated; saveAppSettings is the enforcement point.
  return picked as AppSettingsPatch
}

// `agents` is the ACP agent list (harness/acp/agents.ts). `moi agents` edits
// it; the settings API neither returns nor changes it.
type StoredSettings = AppSettings & { agents?: unknown[] }

let _dir = DATA_DIR
let _store: Conf<StoredSettings> | null = null

// Test seam: point the store at a scratch dir (mirrors setSessionConfigPath).
export function setAppSettingsDir(dir: string): void {
  _dir = dir
  _store = null
}

function store(): Conf<StoredSettings> {
  _store ??= new Conf<StoredSettings>({
    cwd: _dir,
    configName: 'settings',
    schema: {
      autoUpdateSkills: { type: 'boolean', default: false },
      showOnboarding: { type: 'boolean', default: true },
      // Entries are checked one by one when read, so a bad entry does not
      // make the whole settings file invalid.
      agents: { type: 'array' }
    }
  })
  return _store
}

function withoutAgents(stored: StoredSettings): AppSettings {
  const settings: Partial<StoredSettings> = { ...stored }
  delete settings.agents
  return settings as AppSettings
}

export function getAppSettings(): AppSettings {
  return withoutAgents(store().store)
}

// Conf's own path, without opening the store: opening reads the file, which
// the agent's OS user on a managed machine is not allowed to do.
export function appSettingsPath(): string {
  return join(_dir, 'settings.json')
}

// The raw agent list; harness/acp/agents.ts parses it.
export function getAcpAgentList(): unknown[] {
  return store().get('agents') ?? []
}

// Read and write in one synchronous step, so no other write in this process
// lands in between.
export function updateAcpAgentList(update: (agents: unknown[]) => unknown[]): void {
  const settings = store()
  settings.set('agents', update(settings.get('agents') ?? []))
}

// Merge a partial settings object over the stored one and return the result.
// The object-form `set` validates the whole merged store against the schema
// before writing, so an invalid patch throws (`Config schema violation: …`)
// and persists nothing.
export function saveAppSettings(patch: AppSettingsPatch): AppSettings {
  const settings = store()
  if (Object.keys(patch).length > 0) settings.set(patch)
  return withoutAgents(settings.store)
}
