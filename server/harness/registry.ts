// HarnessType → Harness lookup. This is the single import surface for the
// rest of the server: web.ts/api/index.ts/etc. dispatch through harnessFor()
// instead of branching on workspace.type (documented exceptions: cli.ts
// provisioning and tests import harness internals directly).
//
// Built-in harnesses are fixed. User-configured ACP harnesses (`acp:<id>`)
// come from the harness list (./acp/harnesses.ts) and are built on first use.
import { acpHarnessId, acpHarness, isAcpHarness } from '@/lib/harness-types'
import type { AcpHarnessType, BuiltinHarnessType, HarnessType, WorkspaceEntry } from '@/lib/types'

import { type AcpHarnessConfig, findAcpHarness, listAcpHarnesses } from './acp/harnesses'
import { configuredAcpHarness, removedAcpHarness } from './acp/harness'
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

function harnessForConfig(config: AcpHarnessConfig): Harness {
  const harness = acpHarness(config.id)
  const key = JSON.stringify(config)
  const cached = acpHarnesses.get(harness)
  if (cached?.key === key) return cached.harness
  const built = configuredAcpHarness(harness, config)
  acpHarnesses.set(harness, { key, harness: built })
  return built
}

// An untyped registry entry is a Claude Code workspace (pre-typing legacy).
export function harnessFor(ws: Pick<WorkspaceEntry, 'harness'> | HarnessType | undefined): Harness {
  const harness = typeof ws === 'string' ? ws : ws?.harness
  if (isAcpHarness(harness)) {
    const config = findAcpHarness(acpHarnessId(harness))
    if (config) return harnessForConfig(config)
    acpHarnesses.delete(harness)
    return removedAcpHarness(harness)
  }
  return (harness && harness in builtins && builtins[harness]) || claudeCodeHarness
}

export function allHarnesses(): Harness[] {
  const configs = listAcpHarnesses()
  for (const harness of acpHarnesses.keys()) {
    if (!configs.some(config => acpHarness(config.id) === harness)) acpHarnesses.delete(harness)
  }
  return [...Object.values(builtins), ...configs.map(harnessForConfig)]
}

// Is this string a harness moi can actually drive? (Validates the `harness`
// field on workspace registration.)
export function isHarnessType(value: unknown): value is HarnessType {
  if (typeof value !== 'string') return false
  if (isAcpHarness(value)) return Boolean(findAcpHarness(acpHarnessId(value)))
  return value in builtins
}
