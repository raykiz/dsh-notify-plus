import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, chmodSync, lstatSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { prepareHelper } from './mac-helper.js'

const queueDir = join(homedir(), '.dsh', 'tools', 'dsh-approval-queue')
const ROUTE = '/plugins/dsh-notify-plus/navigation'
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const outcomes = new Set(['allowed-once', 'rejected', 'open', 'dismiss', 'unavailable'])

function log(dir, event, id = '-') {
  try {
    const path = join(dir, 'host.log')
    if (existsSync(path) && statSync(path).size > 512 * 1024) renameSync(path, path + '.1')
    appendFileSync(path, new Date().toISOString() + ' ' + id + ' ' + event + '\n', { mode: 0o600 })
  } catch {} // Never let diagnostics interfere with approval.
}

function openApp(args, failed) {
  try {
    const child = spawn('/usr/bin/open', args, { stdio: 'ignore' })
    child.once('error', failed)
    child.once('exit', code => { if (code !== 0) failed() })
  } catch { failed() }
}

// Only a short-lived, single-use navigation target crosses into the renderer.
// This route cannot set a target or answer a request.
function navigation(ctx, dir, launch) {
  let target
  ctx.inject(['webServer'], web => {
    let connected = false
    function handler(req, res) {
      req.resume()
      res.setHeader('Cache-Control', 'no-store')
      if (req.method !== 'POST' || !['navigate', 'ready'].includes(req.headers['x-dsh-approval']) ||
          !LOOPBACK.has(req.socket.remoteAddress) ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
        res.writeHead(403).end()
        return
      }
      if (!connected) log(dir, 'client-connected')
      connected = true
      if (req.headers['x-dsh-approval'] === 'ready') return res.writeHead(204).end()
      const item = target
      target = undefined
      if (!item || Date.now() >= item.expires) return res.writeHead(204).end()
      log(dir, 'navigation-read', item.id)
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ sessionId: item.sessionId }))
    }
    web.effect(() => {
      const unregister = web.get('webServer').register({ kind: 'exact', path: ROUTE, handler })
      log(dir, 'navigation-ready')
      return unregister
    }, 'approval navigation')
  })
  return (id, sessionId) => {
    target = sessionId == null ? undefined : { id, sessionId: String(sessionId), expires: Date.now() + 10000 }
    launch(['-b', 'com.deepseek.dsh', 'dsh://open'], () => log(dir, 'focus-failed', id))
  }
}

async function ask(req, config, id, active, launch) {
  const { queueDir: dir, appPath } = config
  const base = join(dir, id)
  const ts = Date.now()
  const expires = ts + config.timeoutMs
  const reason = typeof req.reason === 'string' ? req.reason : ''
  const body = [req.toolName, reason].filter(Boolean).join(' — ').slice(0, 300)
  const payload = { id, title: config.title + ' — 审批', body, ts, expires }
  let failed = false
  try {
    if (!existsSync(appPath)) return 'missing-helper'
    writeFileSync(base + '.tmp', JSON.stringify(payload), { mode: 0o600, flag: 'wx' })
    renameSync(base + '.tmp', base + '.json')
    log(dir, 'queued', id)
    launch(['-g', appPath], () => { failed = true })
    while (Date.now() < expires && active() && !req.signal?.aborted) {
      if (failed) return 'launch-failed'
      if (existsSync(base + '.decision')) {
        const answer = JSON.parse(readFileSync(base + '.decision', 'utf8'))
        if (answer.id !== id || !Number.isFinite(answer.ts) || answer.ts < ts ||
            answer.ts > Date.now() || Date.now() >= expires || !outcomes.has(answer.decision)) return 'invalid-response'
        return answer.decision
      }
      if (Date.now() - ts >= 3500 && !existsSync(base + '.pending') && !existsSync(base + '.decision')) {
        return 'helper-unresponsive'
      }
      await sleep(120)
    }
    return req.signal?.aborted ? 'cancelled' : active() ? 'timeout' : 'unloaded'
  } catch {
    return 'queue-error'
  } finally {
    for (const ext of ['.tmp', '.json', '.pending', '.decision']) {
      try { rmSync(base + ext, { force: true }) } catch { log(dir, 'cleanup-failed', id) }
    }
  }
}

// Keep the helper protocol local. Only the caller below can convert an
// answer into a Cordis outcome. Every other result returns to the UI.
export function createApprover(ctx, config, runtime = {}) {
  const dir = runtime.dir ?? queueDir
  const launch = runtime.launch ?? openApp
  if (!config.nativeApprovals || (runtime.platform ?? process.platform) !== 'darwin') return
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const info = lstatSync(dir)
    if (!info.isDirectory() || info.uid !== process.getuid()) return
    if (info.mode & 0o077) chmodSync(dir, 0o700)
  } catch { return }
  const navigate = navigation(ctx, dir, launch)
  let active = true
  ctx.effect(() => () => { active = false }, 'approval lifecycle')
  log(dir, 'notify-plus-registered')
  // Desktop starts setup once so macOS can request permission before a tool
  // needs it. A Web host defers setup until the first approval.
  const desktop = runtime.desktop ?? Boolean(process.versions.electron)
  let preparation
  const prepare = () => {
    preparation ??= prepareHelper({ applications: runtime.applications }).then(({ app, installed }) => {
      log(dir, installed ? 'helper-installed' : 'helper-reused')
      if (active && desktop && (installed || !existsSync(join(dir, 'status.json')))) {
        launch(['-g', app], () => log(dir, 'helper-start-failed'))
      }
      return app
    }).catch(error => {
      const reason = /^helper-[a-z-]+$/.test(error.message) ? error.message : 'helper-setup-failed'
      log(dir, reason)
      console.warn('[dsh-notify-plus] ' + reason + '. Using DSH approval UI. See README for macOS setup.')
      return null
    })
    return preparation
  }
  if (desktop && !runtime.helper) void prepare()
  return async req => {
    const helper = runtime.helper ?? await prepare()
    if (!active || req.signal?.aborted) return 'cancelled'
    if (!helper) return 'unavailable'
    const id = randomUUID()
    const result = await ask(req, { ...config, queueDir: dir, appPath: helper }, id, () => active, launch)
    log(dir, result, id)
    if (req.signal?.aborted || !active) return 'cancelled'
    if (result === 'open') navigate(id, req.agent?.id ?? req.agent?.session?.id)
    return result
  }
}
