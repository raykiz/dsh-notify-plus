// Notification lifecycle adapted from dsh-notification 0.2.0 (MIT).
import Schema from '@deepseek-ai/schemastery'
import { createApprover } from './approvals.js'
import { createFocusHandler, desktopNotify, FOCUS_ROUTE } from './desktop.js'

export const name = 'dsh-notify-plus'
export const Config = Schema.object({
  title: Schema.string().default('DeepSeek Harness'),
  notifyOnIdle: Schema.boolean().default(true),
  notifyOnError: Schema.boolean().default(true),
  notifyOnApproval: Schema.boolean().default(true),
  minTurnDurationMs: Schema.number().min(0).default(5000),
  browser: Schema.boolean().default(true),
  browserOnlyWhenHidden: Schema.boolean().default(true),
  desktop: Schema.boolean().default(false),
  desktopAppId: Schema.string().default(''),
  webhookUrl: Schema.string().default('').description('Optional outgoing webhook. Prefer DSH_NOTIFY_PLUS_WEBHOOK_URL.'),
  nativeApprovals: Schema.boolean().default(true).description('Set up the bundled DSH Approvals helper automatically on macOS 13 or later.'),
  timeoutMs: Schema.number().min(1000).max(300000).default(20000),
})

export function apply(ctx, config) {
  const startedAt = new Map()
  const webhook = process.env.DSH_NOTIFY_PLUS_WEBHOOK_URL || config.webhookUrl
  const approve = config.notifyOnApproval && createApprover(ctx, config)
  function notify(summary, body, level, allowDesktop = true) {
    const text = body ? summary + ' — ' + body : summary
    if (allowDesktop && config.desktop) desktopNotify(config.title, text, { appId: config.desktopAppId })
    if (webhook) {
      fetch(webhook, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, summary, body, level, ts: Date.now() }),
      }).catch(() => {})
    }
  }

  ctx.on('agent/status', ({ agent, status }) => {
    if (status === 'running') {
      if (!startedAt.has(agent)) startedAt.set(agent, Date.now())
      return
    }
    const start = startedAt.get(agent)
    startedAt.delete(agent)
    if (status !== 'idle' || !config.notifyOnIdle || start == null) return
    const ms = Date.now() - start
    if (ms >= config.minTurnDurationMs) notify('Agent finished', 'done in ' + Math.round(ms / 1000) + 's', 'info')
  })
  ctx.on('agent/disposed', ({ agent }) => startedAt.delete(agent))
  ctx.on('agent/error', ({ error, turn, step }) => {
    if (!config.notifyOnError) return
    const detail = String(error?.message ?? error ?? 'unknown error').slice(0, 200)
    notify('Agent error', 'turn ' + turn + ', step ' + step + ': ' + detail, 'error')
  })

  // One approval listener for all channels. Only explicit button outcomes
  // settle the request. Webhooks cannot answer, even if they return JSON.
  ctx.on('approval/request', async (req, next) => {
    if (req.signal?.aborted) return 'cancelled'
    if (!config.notifyOnApproval) return next()
    const detail = [req.toolName, req.reason].filter(Boolean).join(' — ').slice(0, 300)
    notify('Approval needed', detail, 'warn', !approve)
    if (!approve) return next()
    const result = await approve(req)
    if (req.signal?.aborted || result === 'cancelled') return 'cancelled'
    if (result === 'allowed-once' || result === 'rejected') return result
    if (config.desktop && !['open', 'timeout', 'dismiss'].includes(result)) {
      desktopNotify(config.title, 'Approval needed — ' + detail, { appId: config.desktopAppId })
    }
    return next()
  }, { prepend: true })

  ctx.inject(['webServer'], web => {
    const handler = createFocusHandler()
    web.effect(() => web.get('webServer').register({ kind: 'exact', path: FOCUS_ROUTE, handler }), 'notify-plus focus')
  })
}
