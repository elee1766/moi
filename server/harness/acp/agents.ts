// ACP agents moi drives through the generic adapter, keyed by id. A workspace
// bound to one stores the harness `acp:<id>`.
//
// The list is `acp-agents.json` in the data dir, owned by the user:
//
//   { "agents": [{ "id": "towa", "name": "towa", "command": "towa", "args": ["serve"] }] }
//
// Any agent that follows the ACP spec works from an entry alone. Agents that
// need protocol workarounds get a provider folder instead (see ../hermes).
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { DATA_DIR } from '../../data-dir'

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
}

const AGENT_ID = /^[a-z0-9][a-z0-9._-]*$/

let agentsPath = join(DATA_DIR, 'acp-agents.json')
let cache: { mtimeMs: number; agents: AcpAgentEntry[] } | null = null

// Test seam.
export function setAcpAgentsPath(path: string): void {
  agentsPath = path
  cache = null
}

export function acpAgentsPath(): string {
  return agentsPath
}

// Re-read when the file changes, so edits apply without a restart. A missing
// file is an empty list.
export function listAcpAgents(): AcpAgentEntry[] {
  let mtimeMs: number
  try {
    mtimeMs = statSync(agentsPath).mtimeMs
  } catch {
    cache = null
    return []
  }
  if (cache?.mtimeMs === mtimeMs) return cache.agents
  cache = { mtimeMs, agents: parseAcpAgents(readFileSync(agentsPath, 'utf8'), agentsPath) }
  return cache.agents
}

export function findAcpAgent(id: string): AcpAgentEntry | undefined {
  return listAcpAgents().find(agent => agent.id === id)
}

// Invalid entries are dropped with a warning naming the problem, so one bad
// entry does not hide the others.
export function parseAcpAgents(text: string, source: string): AcpAgentEntry[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (err) {
    console.warn(`${source}: not valid JSON: ${err instanceof Error ? err.message : err}`)
    return []
  }
  const list = (raw as { agents?: unknown })?.agents
  if (!Array.isArray(list)) {
    console.warn(`${source}: expected { "agents": [...] }`)
    return []
  }
  const seen = new Set<string>()
  const agents: AcpAgentEntry[] = []
  list.forEach((item, index) => {
    const problem = entryProblem(item)
    if (problem) {
      console.warn(`${source}: agents[${index}] ${problem}`)
      return
    }
    const entry = item as AcpAgentEntry
    if (seen.has(entry.id)) {
      console.warn(`${source}: agents[${index}] repeats id "${entry.id}"`)
      return
    }
    seen.add(entry.id)
    agents.push({
      id: entry.id,
      name: entry.name ?? entry.id,
      command: entry.command,
      args: entry.args ?? [],
      ...(entry.description ? { description: entry.description } : {}),
      ...(entry.icon ? { icon: entry.icon } : {}),
      ...(entry.env ? { env: entry.env } : {})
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
  return null
}
