import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import vm from 'node:vm'
import { apply, Config, name } from '../index.js'
import { createApprover } from '../approvals.js'
import { desktopNotify, createFocusHandler } from '../desktop.js'

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const context = t => {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  return ctx
}

test('one package, one patch entry and safe defaults', () => {
  assert.equal(JSON.parse(read('package.json')).name, name)
  assert.ok(read('cordis.patch.yml').includes('name: ' + name))
  assert.equal(Config({}).desktop, false)
  assert.equal(Config({}).webhookUrl, '')
  assert.equal(Config({}).timeoutMs, 20000)
})

test('Cordis dispatch sends one webhook per event, preserves the UI and cancels early', async t => {
  const ctx = context(t)
  const events = []
  t.mock.method(globalThis, 'fetch', async (_, req) => { events.push(JSON.parse(req.body).level) })
  ctx.on('approval/request', () => { events.push('ui'); return 'UI' })
  apply(ctx, Config({ nativeApprovals: false, webhookUrl: 'https://example.invalid/', minTurnDurationMs: 0 }))
  const agent = {}
  ctx.emit('agent/status', { agent, status: 'running' })
  ctx.emit('agent/status', { agent, status: 'idle' })
  ctx.emit('agent/status', { agent, status: 'idle' })
  ctx.emit('agent/error', { error: Error('test'), turn: 1, step: 2 })
  assert.equal(await ctx.waterfall('approval/request', { toolName: 'example' }, () => 'unavailable'), 'UI')
  assert.equal(await ctx.waterfall('approval/request', { signal: AbortSignal.abort() }, () => 'unavailable'), 'cancelled')
  assert.deepEqual(events, ['info','error','warn','ui'])
})

test('macOS bridge validates answers, cleans files, and navigates only once', { skip: process.platform === 'win32' }, async t => {
  const ctx = context(t)
  const dir = fs.mkdtempSync(join(os.tmpdir(), 'notify-test-'))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  let route, mode, focus
  ctx.provide('webServer', { register(r) { route = r; return () => {} } })
  const launch = (args, failed) => {
    if (args[0] === '-b') { focus = args; return }
    if (mode === 'failure') return failed()
    const path = join(dir, fs.readdirSync(dir).find(f => f.endsWith('.json')))
    const q = JSON.parse(fs.readFileSync(path))
    fs.renameSync(path, join(dir, q.id + '.pending'))
    if (mode === 'timeout') return
    const answer = { id: q.id, ts: Date.now(), decision: mode }
    if (mode === 'stale') Object.assign(answer, { ts: q.ts - 1, decision: 'allowed-once' })
    if (mode === 'mismatch') Object.assign(answer, { id: 'wrong', decision: 'allowed-once' })
    fs.writeFileSync(join(dir, q.id + '.decision'), JSON.stringify(answer))
  }
  const config = { ...Config({}), timeoutMs: 160 }
  const ask = createApprover(ctx, config, { dir, helper: dir, platform: 'darwin', launch })
  const req = { agent: { id: 'session-A' }, toolName: 'private command' }
  for (const [result, expected] of Object.entries({
    'allowed-once': 'allowed-once', rejected: 'rejected', open: 'open', dismiss: 'dismiss',
    failure: 'launch-failed', stale: 'invalid-response', mismatch: 'invalid-response',
    invalid: 'invalid-response', unavailable: 'unavailable', timeout: 'timeout',
  })) {
    mode = result
    assert.equal(await ask(req), expected)
    assert.deepEqual(fs.readdirSync(dir), ['host.log'])
  }
  const abort = new AbortController()
  const waiting = ask({ ...req, signal: abort.signal })
  abort.abort()
  assert.equal(await waiting, 'cancelled')
  assert.deepEqual(focus, ['-b', 'com.deepseek.dsh', 'dsh://open'])
  assert.ok(!fs.readFileSync(join(dir, 'host.log'), 'utf8').includes(req.toolName))
  function get(address) {
    const res = { setHeader(){}, writeHead(code){ this.code = code; return this }, end(body){ this.body = body } }
    route.handler({ method: 'POST', headers: { 'x-dsh-approval': 'navigate' }, socket: {remoteAddress: address}, resume(){} }, res)
    return res
  }
  assert.equal(get('192.0.2.1').code, 403)
  assert.equal(JSON.parse(get('127.0.0.1').body).sessionId, 'session-A')
  assert.equal(get('127.0.0.1').code, 204)
})

test('desktop adapters keep data out of command text, tolerate missing tools and guard focus', () => {
  const calls = []
  const spawn = (...args) => {
    calls.push(args)
    const child = new EventEmitter()
    child.unref = () => {}
    if (args[1].includes('-File')) {
      child.stdout = new EventEmitter()
      queueMicrotask(() => {
        child.stdout.emit('data', 'toast shown appid=mock')
        child.emit('exit', 0)
      })
    } else queueMicrotask(() => child.emit('error', new Error('missing')))
    return child
  }
  for (const platform of ['darwin','linux','win32']) {
    desktopNotify('Title','line one\n"quoted"', { platform, spawn, record(){} })
    assert.ok(calls.at(-1)[1].includes('line one\n"quoted"'))
  }
  const res = {writeHead(code){this.code=code}, end(){}}
  createFocusHandler({spawn})({ method: 'POST', headers: {}, socket: {remoteAddress:'127.0.0.1'} }, res)
  assert.equal(res.code, 403)
  assert.equal(calls.length, 3)
})

function client(t, options = {}) {
  const events = new EventEmitter()
  const notices = [], opened = [], requests = []
  const window = {
    __ModuleLoader__: { load(bundle) { assert.equal(bundle.id, name); window.plugin = bundle.factory() } },
    addEventListener: events.on.bind(events), removeEventListener: events.off.bind(events), focus(){},
  }
  class Notification {
    static permission = 'granted'
    constructor(title, options) { notices.push(this); this.body = options.body }
    close(){}
  }
  const document = { visibilityState: 'visible', hasFocus: () => true }
  const fetch = async path => {
    requests.push(path)
    return {status: options.navigate ? 200 : 204, json: async () => ({sessionId:'target'})}
  }
  vm.runInNewContext(read('client.js'), {window,document,Notification,fetch,AbortController})
  const row = {id:'A',displayTitle:'Demo',running:false}
  const source = data => ({
    getSnapshot: () => data,
    subscribe(fn) { events.on('change', fn); return () => events.off('change', fn) },
  })
  const pending = new Map()
  window.plugin.apply({
    effect(fn) { t.after(fn()) }, get(key) { return this[key] },
    sessions: {list: source({ids:['A'], byId:{A:row}})},
    uiSession: {pendingInteractions: source(pending)},
    uiWorkspace: {openSession(id){opened.push(id)}},
  }, { minTurnDurationMs: 0, ...options })
  return {row, pending, document, notices, opened, requests, change: () => events.emit('change')}
}

test('browser filters foreground activity and repeated events, opens the right session', t => {
  const c = client(t)
  c.row.running = true; c.change()
  c.row.running = false; c.change()
  assert.equal(c.notices.length, 0)
  c.document.hasFocus = () => false
  c.row.running = true; c.change()
  c.row.running = false; c.change(); c.change()
  assert.equal(c.notices.length, 1)
  assert.match(c.notices[0].body, /Demo.*finished/)
  c.notices[0].onclick()
  assert.deepEqual(c.opened, ['A'])
  assert.ok(c.requests.includes('/plugins/dsh-notify-plus/focus'))
  c.pending.set('A','question'); c.change(); c.change()
  assert.equal(c.notices.length, 2)
  c.row.origin = 'subagent'
  c.pending.clear(); c.change()
  c.row.running = true; c.change()
  c.row.running = false; c.change()
  assert.equal(c.notices.length, 2)
})

test('native navigation remains available when browser notifications are off', async t => {
  const c = client(t, { browser:false, navigate:true })
  await delay(10)
  assert.deepEqual(c.opened, ['target'])
})
