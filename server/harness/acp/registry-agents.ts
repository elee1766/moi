// The public ACP registry (https://agentclientprotocol.com/registry), used by
// `moi agents add` only. Adding a registry agent installs its pinned version
// into `acp-agents/<id>/<version>/` in the data dir and stores the resulting
// command in the agent list, so the server never fetches or downloads code.
import { chmod, mkdir, rm } from 'node:fs/promises'
import { basename, join, sep } from 'node:path'

import { z } from 'zod'

import { DATA_DIR } from '../../data-dir'
import type { AcpAgentEntry } from './agents'

const REGISTRY_URL = 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'
// A single path segment: no `..`, no separators.
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/

// The registry's contents are downloaded and run, so every agent is checked;
// one that does not match is left out.
const launch = {
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional()
}
const binaryTarget = z.object({
  archive: z.url({ protocol: /^https$/ }),
  sha256: z.string().optional(),
  cmd: z.string().min(1),
  ...launch
})
const packageTarget = z.object({ package: z.string().min(1), ...launch })
const segment = z.string().regex(SAFE_SEGMENT)
const registryAgentSchema = z.object({
  id: segment,
  name: z.string(),
  version: segment,
  description: z.string().optional(),
  icon: z.string().optional(),
  distribution: z.object({
    binary: z.record(z.string(), binaryTarget).optional(),
    npx: packageTarget.optional(),
    uvx: packageTarget.optional()
  })
})

type BinaryTarget = z.infer<typeof binaryTarget>
type PackageTarget = z.infer<typeof packageTarget>
export type RegistryAgent = z.infer<typeof registryAgentSchema>

// How an agent gets onto this machine. `command` is where it will be once
// installed; npm packages name their executable only after install.
export type RegistryInstall =
  | { kind: 'binary'; dir: string; command: string; target: BinaryTarget }
  | { kind: 'npm' | 'uv'; dir: string; target: PackageTarget }

const agentsDir = () => join(DATA_DIR, 'acp-agents')

// Where a registry agent's versions are installed. Null for an id that could
// name a path outside that folder (`..`, `a/b`), so nothing else is deleted.
export function registryAgentDir(id: string): string | null {
  return SAFE_SEGMENT.test(id) ? join(agentsDir(), id) : null
}

export async function fetchAcpRegistry(): Promise<RegistryAgent[]> {
  const res = await fetch(REGISTRY_URL, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`Could not load the ACP registry: HTTP ${res.status}`)
  const body = z.object({ agents: z.array(z.unknown()) }).safeParse(await res.json())
  if (!body.success) throw new Error('The ACP registry returned an unexpected response')
  return body.data.agents.flatMap(item => {
    const agent = registryAgentSchema.safeParse(item)
    return agent.success ? [agent.data] : []
  })
}

// The registry's platform key for this machine (glibc builds on Linux).
function platformKey(): string {
  const os = process.platform === 'win32' ? 'windows' : process.platform
  const arch =
    process.arch === 'arm64' ? 'aarch64' : process.arch === 'x64' ? 'x86_64' : process.arch
  return `${os}-${arch}`
}

// A platform binary comes first: it needs no Node.js or uv. Null when the
// agent ships nothing for this platform.
export function registryInstall(agent: RegistryAgent): RegistryInstall | null {
  const agentDir = registryAgentDir(agent.id)
  if (!agentDir || !SAFE_SEGMENT.test(agent.version)) return null
  const dir = join(agentDir, agent.version)
  const { binary, npx, uvx } = agent.distribution
  const target = binary?.[platformKey()]
  if (target) {
    const command = join(dir, target.cmd)
    if (!command.startsWith(dir + sep)) return null // cmd must stay inside the archive
    return { kind: 'binary', dir, command, target }
  }
  if (npx) return { kind: 'npm', dir, target: npx }
  if (uvx) return { kind: 'uv', dir, target: uvx }
  return null
}

// The installed executable, or null when the agent is not installed yet.
export async function installedCommand(install: RegistryInstall): Promise<string | null> {
  const command =
    install.kind === 'binary'
      ? install.command
      : install.kind === 'uv'
        ? join(install.dir, 'bin', packageName(install.target.package))
        : await npmBin(install.dir, install.target.package)
  return command && (await Bun.file(command).exists()) ? command : null
}

// Install once per version, then return the agent-list fields that launch it.
export async function installRegistryAgent(
  agent: RegistryAgent,
  install: RegistryInstall
): Promise<Pick<AcpAgentEntry, 'command' | 'args' | 'env'>> {
  let command = await installedCommand(install)
  if (!command) {
    await rm(install.dir, { recursive: true, force: true })
    await mkdir(install.dir, { recursive: true })
    try {
      command = await runInstall(install)
    } catch (err) {
      await rm(install.dir, { recursive: true, force: true })
      throw err
    }
  }
  const { args = [], env } = install.target
  return { command, args, ...(env && { env }) }
}

async function runInstall(install: RegistryInstall): Promise<string> {
  const { dir } = install
  if (install.kind === 'binary') {
    await downloadBinary(install.target, dir, install.command)
    return install.command
  }
  if (install.kind === 'npm') {
    // Bun runs moi, so it is always there. `--trust` lets the agent's own
    // install script run, as npm would.
    await run([process.execPath, 'add', '--cwd', dir, '--trust', install.target.package])
    const command = await npmBin(dir, install.target.package)
    if (!command) throw new Error(`${install.target.package} has no executable to run`)
    return command
  }
  await run(['uv', 'tool', 'install', install.target.package], {
    UV_TOOL_DIR: join(dir, 'tools'),
    UV_TOOL_BIN_DIR: join(dir, 'bin')
  })
  const command = join(dir, 'bin', packageName(install.target.package))
  if (!(await Bun.file(command).exists()))
    throw new Error(`${install.target.package} did not install ${command}`)
  return command
}

// `@scope/name@1.2.3` → `@scope/name`; `name==1.2.3` → `name`.
function packageName(spec: string): string {
  const at = spec.lastIndexOf('@')
  const name = at > 0 ? spec.slice(0, at) : spec
  return name.split(/[=<>~!]/)[0]!
}

// The executable npx would pick: the package's only bin, or the one named
// after the package.
async function npmBin(dir: string, spec: string): Promise<string | null> {
  const name = packageName(spec)
  let bin: unknown
  try {
    bin = (await Bun.file(join(dir, 'node_modules', name, 'package.json')).json()).bin
  } catch {
    return null
  }
  const unscoped = name.split('/').pop()!
  const names = typeof bin === 'string' ? [unscoped] : bin ? Object.keys(bin) : []
  const pick = names.length === 1 ? names[0] : names.find(n => n === unscoped)
  return pick ? join(dir, 'node_modules', '.bin', pick) : null
}

// The archive is checked against the registry's sha256 when it gives one.
async function downloadBinary(target: BinaryTarget, dir: string, command: string): Promise<void> {
  const { archive: url, sha256 } = target
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Could not download ${url}: HTTP ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (sha256) {
    const actual = new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
    if (actual !== sha256.toLowerCase())
      throw new Error(`Checksum mismatch for ${url}: expected ${sha256}, got ${actual}`)
  }
  const name = basename(new URL(url).pathname)
  const archive = join(dir, `.download-${name}`)
  await Bun.write(archive, bytes)
  if (/\.zip$/i.test(name)) await run(['unzip', '-q', archive, '-d', dir])
  else if (/\.(tar\.gz|tgz|tar\.bz2|tar\.xz|tar)$/i.test(name))
    await run(['tar', '-xf', archive, '-C', dir])
  else await Bun.write(command, bytes)
  await rm(archive, { force: true })
  if (!(await Bun.file(command).exists()))
    throw new Error(`${url} does not contain ${basename(command)}`)
  await chmod(command, 0o755)
}

async function run(cmd: string[], env?: Record<string, string>): Promise<void> {
  if (!Bun.which(cmd[0]!)) throw new Error(`Installing this agent needs \`${cmd[0]}\` on PATH`)
  const proc = Bun.spawn(cmd, {
    stdout: 'ignore',
    stderr: 'pipe',
    ...(env && { env: { ...process.env, ...env } })
  })
  const code = await proc.exited
  if (code !== 0) {
    const stderr = await new Response(proc.stderr).text()
    throw new Error(`${cmd.join(' ')} exited with ${code}: ${stderr.trim()}`)
  }
}
