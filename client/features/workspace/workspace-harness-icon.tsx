import { WorkspaceIcon, type WorkspaceIconProps } from '@/client/components/shared/workspace-icon'
import { useAcpAgentInfo } from '@/client/features/harness/api'

// WorkspaceIcon with an ACP agent's own icon as the fallback image.
export function WorkspaceHarnessIcon(props: Omit<WorkspaceIconProps, 'agent'>) {
  const agentOf = useAcpAgentInfo([props.harness])
  return <WorkspaceIcon {...props} agent={agentOf(props.harness)} />
}
