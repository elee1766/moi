import acpIcon from '@/client/assets/acp.svg'
import claudeIcon from '@/client/assets/claude.svg'
import hermesIcon from '@/client/assets/hermes.png'
import openaiIcon from '@/client/assets/openai.svg'
import openclawIcon from '@/client/assets/openclaw.svg'
import { BUILTIN_HARNESS_LABEL, acpAgentId, isAcpHarness } from '@/lib/harness-types'
import type { AcpAgentInfo, BuiltinHarnessType, HarnessType } from '@/lib/types'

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

// `agent` describes an ACP agent (from the harness status response, see
// useAcpAgentInfo). Without it an ACP agent shows its id and the generic icon.

export function harnessLabel(harness: HarnessType, agent?: AcpAgentInfo): string {
  if (isAcpHarness(harness)) return agent?.name ?? acpAgentId(harness)
  return BUILTIN_HARNESS_LABEL[harness]
}

// Registry descriptions vary in length, so ACP agents share one subtitle.
export function harnessDescription(harness: HarnessType): string {
  if (isAcpHarness(harness)) return 'ACP agent'
  return builtinDescription[harness]
}

export function harnessIcon(harness: HarnessType, agent?: AcpAgentInfo): string {
  if (isAcpHarness(harness)) return agent?.icon ?? acpIcon
  return builtinIcon[harness]
}
