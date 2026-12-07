import { type ReactNode, useState } from 'react'

import { IconRobot, IconKey, IconPlugConnected, IconSettings } from '@tabler/icons-react'

import { Button } from '@/client/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/client/components/ui/dialog'

import { useAppConfig } from '@/client/api/app-config'
import { useWorkspaceLayoutCtx } from '../workspace-layout-context'
import { AgentsSettings } from './agents-settings'
import { ConnectorsSettings } from './connectors-settings'
import { EnvironmentSettings } from './environment-settings'
import { GeneralSettings } from './general-settings'

export { DialogTrigger as WorkspaceSettingsDialogTrigger } from '@/client/components/ui/dialog'

type SettingsNav = 'general' | 'connectors' | 'environment' | 'agents'

const NAV: { id: SettingsNav; label: string; icon: typeof IconSettings }[] = [
  { id: 'general', label: 'General', icon: IconSettings },
  { id: 'connectors', label: 'Connectors', icon: IconPlugConnected },
  { id: 'environment', label: 'Environment', icon: IconKey },
  { id: 'agents', label: 'Agents', icon: IconRobot }
]

type WorkspaceSettingsDialogProps = {
  initialPage?: SettingsNav
  children: ReactNode
}

export function WorkspaceSettingsDialog({ children, initialPage }: WorkspaceSettingsDialogProps) {
  const [page, setPage] = useState<SettingsNav>(initialPage ?? 'general')

  return (
    <Dialog
      onOpenChange={open => {
        if (open && initialPage) setPage(initialPage)
      }}
    >
      {children}
      <DialogContent className="flex h-[min(680px,90vh)] w-160 flex-col gap-0 overflow-hidden p-0 sm:max-w-[94vw]">
        <WorkspaceSettingsContent page={page} setPage={setPage} />
      </DialogContent>
    </Dialog>
  )
}

type WorkspaceSettingsContentProps = {
  page: SettingsNav
  setPage: (page: SettingsNav) => void
}

function WorkspaceSettingsContent({ page, setPage }: WorkspaceSettingsContentProps) {
  const { environment } = useAppConfig()
  const { isRemote } = useWorkspaceLayoutCtx()
  const pages = NAV.filter(item => {
    if (item.id === 'environment') return !isRemote
    if (item.id === 'agents') return environment === 'cloud'
    return true
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 bg-muted p-2">
      <DialogTitle className="sr-only">Space settings</DialogTitle>

      <nav
        aria-label="Workspace settings"
        className="mx-12 flex shrink-0 justify-center-safe gap-1 overflow-x-auto py-2"
      >
        {pages.map(item => (
          <Button
            key={item.id}
            type="button"
            variant={page === item.id ? 'secondary' : 'ghost'}
            aria-current={page === item.id ? 'page' : undefined}
            onClick={() => setPage(item.id)}
            className="h-14 min-w-16 flex-col gap-1 px-2 text-xs [&>svg]:size-6"
          >
            <item.icon stroke={1.5} />
            {item.label}
          </Button>
        ))}
      </nav>

      {/* Page */}
      <div className="relative scrollbar-thin min-w-0 flex-1 overflow-y-auto rounded-md bg-background shadow-xs">
        <div className="px-8 py-7">
          {page === 'agents' && <AgentsSettings />}
          {page === 'general' && <GeneralSettings />}
          {page === 'connectors' && <ConnectorsSettings />}
          {page === 'environment' && <EnvironmentSettings />}
        </div>
      </div>
    </div>
  )
}
