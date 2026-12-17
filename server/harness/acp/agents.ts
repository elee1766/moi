// ACP agents moi drives through the generic adapter, keyed by id. A workspace
// bound to one stores the harness `acp:<id>`.
//
// The list is the `agents` key of settings.json in the data dir. `moi agents`
// adds and removes entries, downloading registry agents as it adds them
// (./registry-agents.ts). The server only reads the list: it never fetches the
// registry or downloads an agent.
//
// Any agent that follows the ACP spec works from an entry alone. Agents that
// need protocol workarounds get a provider folder instead (see ../hermes).
import { readFileSync, statSync } from 'node:fs'

import { appSettingsPath, saveAcpAgentList } from '../../app-settings'

export type AcpAgentEntry = {
  id: string
  name: string
  description?: string
  // Image URL shown in the agent picker.
  icon?: string
  // Executable name (looked up on the login-shell PATH) or absolute path.
  command: string
  args: string[]
  env?: Record<string, string>
  // ACP auth method id to select after initialize (`authMethods` in the
  // agent's initialize response), e.g. "gemini-api-key".
  auth?: string
  // Set when the agent was added from the ACP registry.
  registry?: { id: string; version: string }
}

const AGENT_ID = /^[a-z0-9][a-z0-9._-]*$/

let cache: { path: string; mtimeMs: number; agents: AcpAgentEntry[] } | null = null

// Re-read when settings.json changes, so `moi agents` edits apply without a
// restart. A missing file or key is an empty list.
export function listAcpAgents(): AcpAgentEntry[] {
  const path = appSettingsPath()
  let mtimeMs: number
  try {
    mtimeMs = statSync(path).mtimeMs
  } catch {
    cache = null
    return []
  }
  if (cache?.path !== path || cache.mtimeMs !== mtimeMs) {
    cache = { path, mtimeMs, agents: parseAcpAgents(readAgentList(path), path) }
  }
  return cache.agents
}

export function findAcpAgent(id: string): AcpAgentEntry | undefined {
  return listAcpAgents().find(agent => agent.id === id)
}

export function isAcpAgentId(id: string): boolean {
  return AGENT_ID.test(id)
}

export function addAcpAgent(agent: AcpAgentEntry): void {
  const path = appSettingsPath()
  const list = readAgentList(path)
  if (parseAcpAgents(list, path).some(a => a.id === agent.id)) {
    throw new Error(`An agent with id "${agent.id}" already exists`)
  }
  saveAcpAgentList([...list, agent])
}

// Entries this file cannot parse are left in place for the user to fix.
export function removeAcpAgent(id: string): void {
  const list = readAgentList(appSettingsPath())
  saveAcpAgentList(list.filter(item => (item as { id?: unknown } | null)?.id !== id))
}

function readAgentList(path: string): unknown[] {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return []
  }
  const agents = (raw as { agents?: unknown } | null)?.agents
  return Array.isArray(agents) ? agents : []
}

// Invalid entries are dropped with a warning naming the problem, so one bad
// entry does not hide the others.
export function parseAcpAgents(list: unknown[], source: string): AcpAgentEntry[] {
  const agents: AcpAgentEntry[] = []
  list.forEach((item, index) => {
    const problem = entryProblem(item)
    if (problem) {
      console.warn(`${source}: agents[${index}] ${problem}`)
      return
    }
    const entry = item as AcpAgentEntry
    if (agents.some(agent => agent.id === entry.id)) {
      console.warn(`${source}: agents[${index}] repeats id "${entry.id}"`)
      return
    }
    agents.push({
      id: entry.id,
      name: entry.name ?? entry.id,
      command: entry.command,
      args: entry.args ?? [],
      ...(entry.description && { description: entry.description }),
      ...(entry.icon && { icon: entry.icon }),
      ...(entry.env && { env: entry.env }),
      ...(entry.auth && { auth: entry.auth }),
      ...(entry.registry && { registry: entry.registry })
    })
  })
  return agents
}

function entryProblem(item: unknown): string | null {
  if (!item || typeof item !== 'object') return 'is not an object'
  const entry = item as Record<string, unknown>
  if (typeof entry.id !== 'string' || !AGENT_ID.test(entry.id))
    return 'needs an "id" of lowercase letters, digits, ".", "_" or "-"'
  if (typeof entry.command !== 'string' || !entry.command) return 'needs a "command"'
  if (entry.name !== undefined && typeof entry.name !== 'string') return '"name" must be a string'
  if (entry.description !== undefined && typeof entry.description !== 'string')
    return '"description" must be a string'
  if (entry.icon !== undefined && typeof entry.icon !== 'string') return '"icon" must be a string'
  if (entry.auth !== undefined && (typeof entry.auth !== 'string' || !entry.auth))
    return '"auth" must be an auth method id'
  if (
    entry.args !== undefined &&
    !(Array.isArray(entry.args) && entry.args.every(a => typeof a === 'string'))
  )
    return '"args" must be a list of strings'
  if (
    entry.env !== undefined &&
    !(
      entry.env &&
      typeof entry.env === 'object' &&
      Object.values(entry.env).every(v => typeof v === 'string')
    )
  )
    return '"env" must map names to strings'
  const registry = entry.registry as Record<string, unknown> | undefined
  if (
    registry !== undefined &&
    !(registry && typeof registry.id === 'string' && typeof registry.version === 'string')
  )
    return '"registry" must have an "id" and a "version"'
  return null
}
