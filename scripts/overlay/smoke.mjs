import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { appendFile, copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { hashFile, info } from '../cleanup-builds.mjs'
import { digestPattern, extractArchive, sevenZip, verifiedArchive } from './artifacts.mjs'

// Exercise the actual shipped ZIP against an extracted, verified base installer.
// Never select or modify a real installation. Preserve failed runs for diagnosis.
const root = resolve('.')
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const target = await verifiedArchive(root, version)
const reportPath = join(target.folder, 'overlay-smoke.json')
assert.ok(!(await info(reportPath)), 'Overlay smoke evidence already exists')
const overlay = JSON.parse(await readFile(join(target.folder, 'overlay-verification.json'), 'utf8'))
assert.equal(overlay.status, 'verified')
assert.equal(overlay.version, version)
const base = await verifiedArchive(root, overlay.fromVersion)
assert.equal(overlay.baseInstallerSha256, base.report.installerSha256)
assert.equal(overlay.targetInstallerSha256, target.report.installerSha256)
assert.equal(overlay.name, `HAPI-Desktop-${base.version}-to-${version}-win-x64-overlay.zip`)
const zip = join(target.folder, overlay.name)
assert.equal(await hashFile(zip), overlay.sha256, 'Overlay ZIP changed')
const work = await mkdtemp(join(target.folder, 'overlay-smoke-'))
const log = join(work, 'smoke.log')
const payload = join(work, 'payload')
const pwsh = process.env.HAPI_TEST_PWSH ?? (process.platform === 'win32' ? 'powershell.exe' : 'pwsh')
const execute = promisify(execFile)

try {
  await sevenZip(['t', zip], log)
  await sevenZip(['x', '-y', zip, `-o${payload}`], log)
  assert.equal(await hashFile(join(payload, 'manifest.json')), overlay.manifestSha256)
  const manifest = JSON.parse(await readFile(join(payload, 'manifest.json'), 'utf8'))
  assert.equal(manifest.fromVersion, base.version)
  assert.equal(manifest.version, version)
  assert.equal(manifest.baseAsarSha256, base.report.appAsarSha256)
  assert.equal(manifest.targetAsarSha256, target.report.appAsarSha256)
  assert.match(manifest.targetAsarSha256, digestPattern)
  const candidate = join(payload, 'resources', 'app.asar')
  assert.equal(await hashFile(candidate), manifest.targetAsarSha256)
  const install = await extractArchive(base, join(work, 'base'), log)
  const installed = join(install, 'resources', 'app.asar')
  const backup = join(
    install,
    'resources',
    `app.asar.backup-${base.version}-${manifest.baseAsarSha256.slice(0, 12)}`,
  )
  const sentinel = join(install, 'user-data-sentinel.txt')
  await writeFile(sentinel, 'untouched draft fixture', { flag: 'wx' })

  async function run(args = [], entry = join(payload, 'Update.ps1')) {
    await appendFile(log, `PowerShell ${args.includes('-Restore') ? 'restore' : 'upgrade'}\n`)
    try {
      const { stdout, stderr } = await execute(
        pwsh,
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          entry,
          '-InstallDir',
          install,
          ...args,
        ],
        { encoding: 'utf8', timeout: 30_000 },
      )
      await appendFile(log, stdout + stderr + '\n')
      return stdout
    } catch (error) {
      await appendFile(log, String(error.stdout ?? '') + String(error.stderr ?? '') + '\n')
      throw error
    }
  }

  assert.match(await run(), /Completed/)
  assert.equal(await hashFile(installed), manifest.targetAsarSha256)
  assert.equal(await hashFile(backup), manifest.baseAsarSha256)
  assert.match(await run(), /already installed/)
  assert.match(await run(['-Restore']), /Backup restored/)
  assert.equal(await hashFile(installed), manifest.baseAsarSha256)
  assert.match(await run(['-Restore']), /already installed/)

  // Corrupt only copies under this run's build directory, then restore them.
  const verifiedCandidate = join(work, 'verified-target.asar')
  await copyFile(candidate, verifiedCandidate, constants.COPYFILE_EXCL)
  await writeFile(candidate, 'damaged payload fixture')
  await assert.rejects(run(), /Update or backup checksum mismatch/)
  assert.equal(await hashFile(installed), manifest.baseAsarSha256)
  await copyFile(verifiedCandidate, candidate)

  await writeFile(installed, 'mismatched base fixture')
  await assert.rejects(run(), /does not match this package base/)
  assert.equal(await readFile(installed, 'utf8'), 'mismatched base fixture')
  await copyFile(backup, installed)

  // Force the post-replacement check to fail and verify its rollback on real ASAR bytes.
  const wrapper = join(payload, 'failed-verification.ps1')
  await writeFile(
    wrapper,
    [
      'param([string]$InstallDir)',
      '$global:HapiOverlaySmokeInstalledPath = Join-Path $InstallDir "resources/app.asar"',
      'function Get-FileHash {',
      '  param([string]$LiteralPath, [string]$Algorithm)',
      '  $value = Microsoft.PowerShell.Utility\\Get-FileHash -LiteralPath $LiteralPath -Algorithm $Algorithm',
      `  if ($LiteralPath -eq $global:HapiOverlaySmokeInstalledPath -and $value.Hash -eq '${manifest.targetAsarSha256}') { $value.Hash = '0' * 64 }`,
      '  return $value',
      '}',
      '& (Join-Path $PSScriptRoot "Update.ps1") -InstallDir $InstallDir',
      'exit $LASTEXITCODE',
    ].join('\n'),
    { flag: 'wx' },
  )
  await assert.rejects(run([], wrapper), /Installed checksum mismatch/)
  assert.equal(await hashFile(installed), manifest.baseAsarSha256)
  assert.equal(await hashFile(backup), manifest.baseAsarSha256)
  assert.equal(await hashFile(join(install, 'HAPI Desktop.exe')), base.report.executableSha256)
  assert.equal(await readFile(sentinel, 'utf8'), 'untouched draft fixture')
  assert.equal(await hashFile(zip), overlay.sha256)
  const { stdout: engineVersion } = await execute(pwsh, [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    '$PSVersionTable.PSVersion.ToString()',
  ])
  const report = {
    status: 'passed',
    environment: `${process.platform} PowerShell ${engineVersion.trim()}`,
    fromVersion: base.version,
    version,
    baseInstallerSha256: base.report.installerSha256,
    overlaySha256: overlay.sha256,
    baseAsarSha256: manifest.baseAsarSha256,
    targetAsarSha256: manifest.targetAsarSha256,
    checks: [
      'upgrade',
      'repeat upgrade',
      'restore',
      'repeat restore',
      'reject damaged payload and preserve installation',
      'reject mismatched base and preserve installation',
      'restore original application after post-replacement verification failure',
      'preserve executable and synthetic user data',
    ],
    windowsInstallationTested: false,
    completedAt: new Date().toISOString(),
  }
  await copyFile(log, join(target.folder, 'overlay-smoke.log'), constants.COPYFILE_EXCL)
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  await rm(work, { recursive: true })
  console.log(JSON.stringify(report, null, 2))
} catch (error) {
  console.error(`Overlay smoke failed; diagnostics retained at ${work}`)
  throw error
}
