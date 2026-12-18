import { afterEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { setAppSettingsDir } from '../../app-settings'
import { DATA_DIR } from '../../data-dir'
import { addAcpAgent, listAcpAgents, removeAcpAgent } from './agents'

let dir = ''

afterEach(async () => {
  setAppSettingsDir(DATA_DIR)
  await rm(dir, { recursive: true, force: true })
})

// Writes within one file-timestamp tick share a modification time.
test('the agent list reflects back-to-back writes', async () => {
  dir = await mkdtemp(join(tmpdir(), 'acp-agents-'))
  setAppSettingsDir(dir)
  for (let i = 0; i < 20; i++) {
    addAcpAgent({ id: `agent-${i}`, name: 'Agent', command: 'agent', args: [] })
    expect(listAcpAgents().map(agent => agent.id)).toEqual([`agent-${i}`])
    removeAcpAgent(`agent-${i}`)
    expect(listAcpAgents()).toEqual([])
  }
})
