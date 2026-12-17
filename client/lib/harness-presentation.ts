import acpIcon from '@/client/assets/acp.svg'
import claudeIcon from '@/client/assets/claude.svg'
import hermesIcon from '@/client/assets/hermes.png'
import openaiIcon from '@/client/assets/openai.svg'
import openclawIcon from '@/client/assets/openclaw.svg'
import { BUILTIN_HARNESS_LABEL, acpAgentId, isAcpHarness } from '@/lib/harness-types'
import type {
  AcpAgentInfo,
  AcpHarnessType,
  BuiltinHarnessType,
  HarnessStatuses,
  HarnessType
} from '@/lib/types'

const builtinDescription: Record<BuiltinHarnessType, string> = {
  'claude-code': 'Anthropic',
  codex: 'OpenAI',
  openclaw: 'Open-source',
  hermes: 'Nous Research'
}

const builtinIcon: Record<BuiltinHarnessType, string> = {
  'claude-code': claudeIcon,
  openclaw: openclawIcon,
  codex: openaiIcon,
  hermes: hermesIcon
}

// ACP agents are configured on the server and described in the harness status
// response. Remembered here so plain lookups work outside React.
const acpAgents = new Map<AcpHarnessType, AcpAgentInfo>()

export function rememberAcpAgents(statuses: HarnessStatuses): HarnessStatuses {
  for (const [harness, status] of Object.entries(statuses)) {
    if (isAcpHarness(harness) && status?.agent) acpAgents.set(harness, status.agent)
  }
  return statuses
}

export function harnessLabel(harness: HarnessType): string {
  if (isAcpHarness(harness)) return acpAgents.get(harness)?.name ?? acpAgentId(harness)
  return BUILTIN_HARNESS_LABEL[harness]
}

export function harnessDescription(harness: HarnessType): string {
  if (isAcpHarness(harness)) return acpAgents.get(harness)?.description ?? 'ACP agent'
  return builtinDescription[harness]
}

export function harnessIcon(harness: HarnessType): string {
  if (isAcpHarness(harness)) return acpAgents.get(harness)?.icon ?? acpIcon
  return builtinIcon[harness]
}
