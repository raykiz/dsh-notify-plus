import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, mkdir, rm, readdir, stat, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { Context } from '@deepseek-ai/cordis'
import { prepareHelper, readArchive, supported } from '../mac-helper.js'
import { createApprover } from '../approvals.js'
import { Config } from '../index.js'

const mac = { skip: !supported() }
async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'notify-plus-test-'))
  const applications = join(home, 'My Applications')
  const app = join(applications, 'DSH Approvals.app')
  const dir = join(home, 'queue')
  const ctx = new Context()
  t.after(async () => {
    await ctx.fiber.dispose()
    await rm(home, { recursive: true, force: true })
  })
  return { home, applications, app, ctx, dir }
}

test('the npm allowlist includes the pinned, intact archive without an install hook', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
  assert(pkg.files.includes('mac-helper.js'))
  assert(pkg.files.includes('helper/DSH-Approvals-0.2.0-macOS-universal.zip'))
  for (const hook of ['preinstall','install','postinstall','prepare']) assert.equal(pkg.scripts[hook], undefined)
  const zip = await readArchive()
  assert.equal(zip.subarray(0,2).toString(), 'PK')
})

test('unsupported platforms and disabled approvals do not run setup', async t => {
  assert(!supported('darwin', '21.6.0', 'arm64'))
  assert(!supported('linux', '25.0.0', 'x64'))
  assert(supported('darwin', '22.0.0', 'x64'))
  assert(supported('darwin', '25.0.0', 'arm64'))
  const { ctx, dir, applications, home } = await fixture(t)
  for (const platform of ['linux', 'win32', 'darwin']) {
    const config = Config({nativeApprovals: platform !== 'darwin'})
    assert.equal(createApprover(ctx, config, {platform, applications, dir, desktop:true}), undefined)
  }
  assert.deepEqual(await readdir(home), [])
})

test('digest mismatch blocks extraction', async t => {
  const { home, applications } = await fixture(t)
  const source = join(home, 'invalid.zip')
  const bytes = await readArchive()
  bytes[100] ^= 1
  await writeFile(source, bytes)
  await assert.rejects(readArchive(source), /helper-integrity/)
  if (supported()) await assert.rejects(prepareHelper({ applications, source }), /helper-integrity/)
  assert.deepEqual(await readdir(home), ['invalid.zip'])
})

test('fresh concurrent setup is atomic, signed, universal and reusable offline', mac, async t => {
  const { applications, app } = await fixture(t)
  const results = await Promise.all([prepareHelper({ applications }), prepareHelper({ applications })])
  assert.equal(results.filter(r => r.installed).length, 1)
  assert.deepEqual(await readdir(applications), ['DSH Approvals.app'])
  const bin = join(app, 'Contents/MacOS/DSHApprovals')
  const info = await stat(bin)
  assert(info.mode & 0o100)
  execFileSync('/usr/bin/lipo', [bin, '-verify_arch', 'arm64', 'x86_64'])
  const again = await prepareHelper({ applications, source: 'missing.zip' })
  assert.deepEqual(again, {app, installed:false})
  assert.equal((await stat(bin)).ino, info.ino)
  await writeFile(join(app, 'Contents/Info.plist'), 'broken')
  await assert.rejects(prepareHelper({ applications }))
  assert.equal(await readFile(join(app, 'Contents/Info.plist'), 'utf8'), 'broken')
})

test('no overwrite or launch of conflicting files or symlinks', mac, async t => {
  const { applications, app, home } = await fixture(t)
  await mkdir(applications)
  await symlink(home, app)
  await assert.rejects(prepareHelper({ applications }), /helper-conflict/)
  await rm(app)
  await writeFile(app, 'custom')
  await assert.rejects(prepareHelper({ applications }), /helper-conflict/)
  assert.equal(await readFile(app, 'utf8'), 'custom')
})

test('Desktop prepares once before approval, Web waits until an approval', mac, async t => {
  for (const desktop of [true,false]) {
    const { ctx, dir, applications, app, home } = await fixture(t)
    const launches = []
    const ask = createApprover(ctx, Config({}), {
      desktop, applications, dir,
      launch(args, failed) { launches.push(args); failed() },
    })
    if (!desktop) assert.deepEqual(await readdir(home), ['queue'])
    assert.equal(await ask({toolName:'test'}), 'launch-failed')
    assert.deepEqual(launches, Array(desktop ? 2 : 1).fill(['-g', app]))
    assert.deepEqual(await readdir(dir), ['host.log'])
  }
})
