import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, release } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const appName = 'DSH Approvals.app'
const identifier = 'ai.deepseek.dsh-approvals-v2'
const version = '0.2.0'
const archive = new URL('./helper/DSH-Approvals-0.2.0-macOS-universal.zip', import.meta.url)
const digest = '7ac94a6150dd7dad3f087af6311209d29372876987bdfe1a429cc48a8c20dedd'
const options = { timeout: 5000, maxBuffer: 64 * 1024 }

export function supported(platform = process.platform, kernel = release(), arch = process.arch) {
  return platform === 'darwin' && Number(kernel.split('.')[0]) >= 22 && ['arm64', 'x64'].includes(arch)
}

export async function readArchive(source = archive) {
  // Verify the exact bytes passed to ditto, including when loaded through Electron.
  const bytes = await readFile(source)
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw Error('helper-integrity')
  return bytes
}

async function checkApp(app) {
  const stat = await lstat(app)
  if (!stat.isDirectory()) throw Error('helper-conflict')
  const plist = join(app, 'Contents', 'Info.plist')
  const bin = join(app, 'Contents', 'MacOS', 'DSHApprovals')
  if (!(await lstat(bin)).isFile()) throw Error('helper-executable')
  await exec('/usr/bin/codesign', [
    '--verify', '--strict', '--all-architectures', '-R', '=identifier "' + identifier + '"', app,
  ], options)
  for (const [key, expected] of [['CFBundleExecutable', 'DSHApprovals'], ['CFBundleShortVersionString', version]]) {
    const { stdout } = await exec('/usr/bin/plutil', ['-extract', key, 'raw', plist], options)
    if (stdout.trim() !== expected) throw Error('helper-incompatible')
  }
}

async function present(app) {
  try { await lstat(app); return true } catch (err) {
    if (err.code === 'ENOENT') return false
    throw err
  }
}

// Called by the plugin host, never by npm lifecycle scripts. Preserve manually
// installed builds. A conflict or failed validation leaves approval in DSH.
export async function prepareHelper({ applications = join(homedir(), 'Applications'), source = archive } = {}) {
  if (!supported()) throw Error('helper-unsupported')
  const app = join(applications, appName)
  if (await present(app)) {
    await checkApp(app)
    return { app, installed: false }
  }
  const bytes = await readArchive(source)
  await mkdir(applications, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(applications, '.dsh-notify-plus-'))
  try {
    const input = join(stage, 'helper.zip')
    const candidate = join(stage, appName)
    await writeFile(input, bytes, { flag: 'wx', mode: 0o600 })
    await exec('/usr/bin/ditto', ['-x', '-k', input, stage], options)
    await checkApp(candidate)
    try {
      if (!(await present(app))) {
        await rename(candidate, app)
        return { app, installed: true }
      }
    } catch (err) {
      // Another DSH profile may have finished first.
      if (!['EEXIST', 'ENOTEMPTY'].includes(err.code)) throw err
    }
    await checkApp(app)
    return { app, installed: false }
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}
