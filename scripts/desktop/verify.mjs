import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const id = '12345678-1234-1234-1234-123456789abc'
const content = JSON.stringify({ format: 'gantt', version: 1, projectId: id })
const origin = 'http://localhost:3000'
const expected = `${origin}/projects/${id}`
const temp = mkdtempSync(join(tmpdir(), 'gantt-shortcut-'))
const windowsDir = resolve('scripts/desktop/windows')
const macApp = process.env.GANTT_MAC_APP
const pwsh = process.env.GANTT_PWSH
assert.ok(macApp || pwsh, 'Set GANTT_MAC_APP and/or GANTT_PWSH')

function run(name, command, args, expectedUrl) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  assert.ifError(result.error)
  if (expectedUrl) {
    assert.equal(result.status, 0, `${name}: ${result.stderr}`)
    assert.equal(result.stdout.trim(), expectedUrl, name)
  } else {
    assert.equal(result.status, 1, `${name}: expected a controlled rejection (${result.stderr})`)
  }
}

try {
  const cases = [
    ['工程表 (test).ppmp', content, expected],
    ['uppercase.PPMP', content.replace(id, id.toUpperCase()), `${origin}/projects/${id.toUpperCase()}`],
    ['untrusted-url.ppmp', JSON.stringify({ ...JSON.parse(content), url: 'https://example.invalid/' }), expected],
    ['legacy.gantt', content, expected],
    ['wrong-extension.json', content],
    ['bad-json.ppmp', '{'],
    ['array.ppmp', `[${content}]`],
    ['bad-format.ppmp', content.replace('gantt', 'other')],
    ['wrong-case-field.ppmp', content.replace('projectId', 'ProjectId')],
    ['bad-version.ppmp', content.replace('":1', '":2')],
    ['boolean-version.ppmp', content.replace('":1', '":true')],
    ['string-version.ppmp', content.replace('":1', '":"1"')],
    ['numeric-version.ppmp', content.replace('":1', '":1.0'), expected],
    ['path-injection.ppmp', content.replace(id, '../admin')],
    ['large.ppmp', ' '.repeat(4096) + content],
    ['invalid-utf8.ppmp', Buffer.from([0xff, 0xfe, 0x00])],
  ]
  const folder = join(temp, 'folder.ppmp')
  mkdirSync(folder)
  for (const [name, body] of cases) writeFileSync(join(temp, name), body)
  const checks = [...cases.map(([name, , url]) => [join(temp, name), origin, url]), [folder, origin], [join(temp, 'missing.ppmp'), origin],
    [join(temp, cases[0][0]), 'https://example.test', `https://example.test/projects/${id}`],
    [join(temp, cases[0][0]), 'http://example.test'],
    [join(temp, cases[0][0]), 'https://example.test/path'],
    [join(temp, cases[0][0]), 'https://user:pass@example.test'],
    [join(temp, cases[0][0]), 'https://example.test/?q=1']]

  if (macApp) {
    for (const [path, base, url] of checks) run(`macOS ${path} ${base}`, join(macApp, 'Contents/MacOS/GanttShortcut'), ['--resolve', base, path], url)
    console.log(`macOS: ${checks.length} checks passed`)
  }

  if (pwsh) {
    const runner = join(temp, 'resolve.ps1')
    writeFileSync(runner, 'param($Source, $Path, $Origin)\n$ErrorActionPreference = "Stop"\n. $Source\nGet-GanttProjectUrl -ShortcutPath $Path -Origin $Origin\n')
    for (const [path, base, url] of checks) run(`PowerShell ${path} ${base}`, pwsh, ['-NoProfile', '-NonInteractive', '-File', runner, join(windowsDir, 'Shortcut.ps1'), path, base], url)
    console.log(`PowerShell: ${checks.length} checks passed`)
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
