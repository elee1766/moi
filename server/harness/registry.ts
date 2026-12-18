// HarnessType → Harness lookup. This is the single import surface for the
// rest of the server: web.ts/api/index.ts/etc. dispatch through harnessFor()
// instead of branching on workspace.type (documented exceptions: cli.ts
// provisioning and tests import harness internals directly).
//
// Built-in harnesses are fixed. ACP agents (`acp:<id>`) come from the agent
// list (./acp/agents.ts) and are built on first use.
import { acpAgentId, acpHarness, isAcpHarness } from '@/lib/harness-types'
import type { AcpHarnessType, BuiltinHarnessType, HarnessType, WorkspaceEntry } from '@/lib/types'

import { type AcpAgentEntry, findAcpAgent, listAcpAgents } from './acp/agents'
import { acpAgentHarness, removedAgentHarness } from './acp/harness'
import { claudeCodeHarness } from './claude-code'
import { codexHarness } from './codex'
import { hermesHarness } from './hermes'
import { openclawHarness } from './openclaw'
import type { Harness } from './types'

export type { Harness, HarnessCapabilities, SendMessageInput } from './types'

const builtins = {
  'claude-code': claudeCodeHarness,
  openclaw: openclawHarness,
  codex: codexHarness,
  hermes: hermesHarness
} satisfies Record<BuiltinHarnessType, Harness>

// Keyed by the entry's content: an edited entry gets a new harness, so its
// command applies to the next spawn, and other settings changes keep it.
const acpHarnesses = new Map<AcpHarnessType, { key: string; harness: Harness }>()

function harnessForAgent(agent: AcpAgentEntry): Harness {
  const harness = acpHarness(agent.id)
  const key = JSON.stringify(agent)
  const cached = acpHarnesses.get(harness)
  if (cached?.key === key) return cached.harness
  const built = acpAgentHarness(harness, agent)
  acpHarnesses.set(harness, { key, harness: built })
  return built
}

// An untyped registry entry is a Claude Code workspace (pre-typing legacy).
export function harnessFor(ws: Pick<WorkspaceEntry, 'harness'> | HarnessType | undefined): Harness {
  const harness = typeof ws === 'string' ? ws : ws?.harness
  if (isAcpHarness(harness)) {
    const agent = findAcpAgent(acpAgentId(harness))
    if (agent) return harnessForAgent(agent)
    acpHarnesses.delete(harness)
    return removedAgentHarness(harness)
  }
  return (harness && harness in builtins && builtins[harness]) || claudeCodeHarness
}

export function allHarnesses(): Harness[] {
  const agents = listAcpAgents()
  for (const harness of acpHarnesses.keys()) {
    if (!agents.some(agent => acpHarness(agent.id) === harness)) acpHarnesses.delete(harness)
  }
  return [...Object.values(builtins), ...agents.map(harnessForAgent)]
}

// Is this string a harness moi can actually drive? (Validates the `harness`
// field on workspace registration.)
export function isHarnessType(value: unknown): value is HarnessType {
  if (typeof value !== 'string') return false
  if (isAcpHarness(value)) return Boolean(findAcpAgent(acpAgentId(value)))
  return value in builtins
}
