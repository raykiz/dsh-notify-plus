// An isolated Cordis context exercises the real helper without a DSH agent.
import { Context } from '@deepseek-ai/cordis'
import { Config, apply } from '../index.js'

if (process.platform !== 'darwin') throw new Error('This test requires macOS.')
delete process.env.DSH_NOTIFY_PLUS_WEBHOOK_URL
const ctx = new Context()
try {
  ctx.on('approval/request', () => 'UI fallback')
  apply(ctx, Config({ title: 'DSH Notify Plus · Test', timeoutMs: 30000 }))
  console.log('Choose Reject in the test notification within 30 seconds. No command will run.')
  const result = await ctx.waterfall('approval/request', {
    toolName: 'Test only · 请点拒绝',
    reason: 'No command will run. 不会执行任何命令。',
  }, () => 'unavailable')
  console.log('Result:', result)
  if (result !== 'rejected') process.exitCode = 1
} finally {
  await ctx.fiber.dispose()
}
