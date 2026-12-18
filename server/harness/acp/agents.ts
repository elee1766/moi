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

import { z } from 'zod'

import { appSettingsPath, saveAcpAgentList } from '../../app-settings'

const AGENT_ID = /^[a-z0-9][a-z0-9._-]*$/

const agentEntrySchema = z
  .object({
    id: z.string().regex(AGENT_ID, 'use lowercase letters, digits, ".", "_" or "-"'),
    name: z.string().optional(),
    description: z.string().optional(),
    // Image URL shown in the agent picker.
    icon: z.string().optional(),
    // Executable name (looked up on the login-shell PATH) or absolute path.
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    env: z.record(z.string(), z.string()).optional(),
    // ACP auth method id to select after initialize (`authMethods` in the
    // agent's initialize response), e.g. "gemini-api-key".
    auth: z.string().min(1).optional(),
    // Set when the agent was added from the ACP registry.
    registry: z.object({ id: z.string(), version: z.string() }).optional()
  })
  .transform(entry => ({ ...entry, name: entry.name ?? entry.id }))

export type AcpAgentEntry = z.output<typeof agentEntrySchema>

let cache: { path: string; mtimeMs: number; agents: AcpAgentEntry[] } | null = null

// Re-read when settings.json changes, so `moi agents` edits apply without a
// restart. A missing file or key is an empty list. Synchronous because harness
// lookups are.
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
  try {
    const agents = (JSON.parse(readFileSync(path, 'utf8')) as { agents?: unknown } | null)?.agents
    return Array.isArray(agents) ? agents : []
  } catch {
    return []
  }
}

// Invalid entries are dropped with a warning naming the problem, so one bad
// entry does not hide the others.
export function parseAcpAgents(list: unknown[], source: string): AcpAgentEntry[] {
  const agents: AcpAgentEntry[] = []
  list.forEach((item, index) => {
    const parsed = agentEntrySchema.safeParse(item)
    if (!parsed.success) {
      console.warn(`${source}: agents[${index}] ${z.prettifyError(parsed.error)}`)
    } else if (agents.some(agent => agent.id === parsed.data.id)) {
      console.warn(`${source}: agents[${index}] repeats id "${parsed.data.id}"`)
    } else {
      agents.push(parsed.data)
    }
  })
  return agents
}
