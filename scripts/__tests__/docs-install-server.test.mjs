import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const installer = readFileSync(new URL('../../deploy/install-server.sh', import.meta.url), 'utf8')
const originalEnv = 'DOMAIN=b24-js-sdk.bx-shef.by\nFEEDBACK_ENABLED=true\nFEEDBACK_GITHUB_TOKEN=fixture-only\n'

function runUpdate(t, failAt = '') {
  const directory = mkdtempSync(join(tmpdir(), 'sdk-docs-update-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const bin = join(directory, 'bin')
  mkdirSync(bin)
  const shell = join(directory, 'install-server.sh')
  writeFileSync(shell, installer.replace('DIR=/home/bitrix/b24-js-sdk-docs', 'DIR=' + directory))
  writeFileSync(join(directory, '.env'), originalEnv)
  writeFileSync(join(directory, 'docker-compose.prod.yml'), 'previous compose\n')
  writeFileSync(join(bin, 'curl'), [
    '#!/usr/bin/env bash',
    'case "${!#}" in',
    '  */docker-compose.prod.yml) printf "new compose\\n" > "${@: -2:1}" ;;',
    '  */llms.txt) printf "https://b24-js-sdk.bx-shef.by\\n"; head -c 262144 /dev/zero | tr "\\0" x ;;',
    '  *) exit 90 ;;',
    'esac'
  ].join('\n'), { mode: 0o700 })
  writeFileSync(join(bin, 'docker'), [
    '#!/usr/bin/env bash',
    'printf "%s\\n" "$*" >> "$DOCKER_LOG"',
    'if [[ "$1" == inspect ]]; then printf "sha256:%064d\\n" 1; exit 0; fi',
    'if [[ "$1" == exec && "$2" == proxy ]]; then exit 0; fi',
    '[[ "$1" == compose ]] || exit 91',
    'if [[ "$*" == *"--pull never"* ]]; then grep -q "sha256:" -- "$7"; exit $?; fi',
    'if [[ -n "$FAIL_AT" && "$*" == *" $FAIL_AT "* ]]; then printf "compose error includes fixture-only\\n" >&2; exit 1; fi'
  ].join('\n'), { mode: 0o700 })
  const result = spawnSync('bash', [shell, '--update'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: bin + ':' + process.env.PATH, DOCKER_LOG: join(directory, 'docker.log'), FAIL_AT: failAt }
  })
  const backup = readdirSync(directory).find(name => name.startsWith('docker-compose.prod.yml.backup.'))
  if (failAt !== 'config') {
    assert.ok(backup)
    assert.equal(readFileSync(join(directory, backup), 'utf8'), 'previous compose\n')
  }
  assert.equal(readFileSync(join(directory, '.env'), 'utf8'), originalEnv)
  assert.doesNotMatch(result.stdout + result.stderr, /fixture-only/)
  return { result, compose: readFileSync(join(directory, 'docker-compose.prod.yml'), 'utf8'), commands: readFileSync(join(directory, 'docker.log'), 'utf8') }
}

test('update refreshes only the site, keeps .env and reads all of llms.txt', (t) => {
  const { result, compose, commands } = runUpdate(t)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(compose, 'new compose\n')
  assert.match(result.stdout, /адрес сайта совпадает/)
  assert.match(commands, /config --quiet[\s\S]*pull sdk-docs[\s\S]*up -d --no-deps --wait --wait-timeout 90 sdk-docs[\s\S]*exec proxy wget/)
})

test('update restores the original Compose and local image if the new container is unhealthy', (t) => {
  const { result, compose, commands } = runUpdate(t, 'up')
  assert.equal(result.status, 1)
  assert.equal(compose, 'previous compose\n')
  assert.match(result.stderr, /Прежний Compose и локальный образ восстановлены/)
  assert.match(commands, /inspect[\s\S]*pull sdk-docs[\s\S]*up -d --no-deps --pull never --wait/)
})

test('update hides errors that may contain the contents of .env', (t) => {
  const { result, compose, commands } = runUpdate(t, 'config')
  assert.equal(result.status, 1)
  assert.equal(compose, 'previous compose\n')
  assert.match(result.stderr, /проверьте синтаксис Compose и \.env/)
  assert.doesNotMatch(commands, /pull sdk-docs|up -d/)
})
