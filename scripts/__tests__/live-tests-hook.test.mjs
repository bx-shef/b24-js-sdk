#!/usr/bin/env node
// Гард шага «Вебхук жив» в .github/workflows/live-tests.yml (#230, PR #232).
//
// Вебхук тестового портала (секрет B24_HOOK) живёт около 15 дней. Мёртвый вебхук
// раньше выглядел как десятки упавших тестов и таймаутов; шаг «Вебхук жив» превращает
// это в одну понятную ошибку. Тест проверяет два слоя:
//
//   - структура: шаг стоит до checkout, а шаг с `!cancelled()` (навыки) требует
//     успешной подготовки — иначе после провала проверки он даёт вторую, непонятную
//     ошибку в пустом каталоге;
//   - поведение: скрипт шага вынимается из YAML и запускается bash'ем против
//     локальной заглушки портала; проверяются код выхода, текст ошибки, число
//     запросов (что повторяется, а что нет) и что ключ вебхука не попадает в вывод.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from 'js-yaml'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const workflow = load(readFileSync(join(ROOT, '.github/workflows/live-tests.yml'), 'utf8'))
const steps = workflow.jobs.portal.steps
const hookStep = steps.find(step => step.name === 'Вебхук жив')
const KEY = 'k3yAbCdEf0123456'

test('шаг «Вебхук жив» есть и стоит до checkout', () => {
  assert.ok(hookStep, 'нет шага «Вебхук жив»')
  const hookAt = steps.indexOf(hookStep)
  const checkoutAt = steps.findIndex(step => String(step.uses ?? '').startsWith('actions/checkout@'))
  assert.ok(hookAt >= 0 && hookAt < checkoutAt, 'проверка вебхука должна идти до checkout')
})

test('шаг с !cancelled() требует успешной подготовки', () => {
  const ids = new Set(steps.map(step => step.id).filter(Boolean))
  const loose = steps.filter(step => /!\s*cancelled\(\)/.test(String(step.if ?? '')))
  assert.ok(loose.length > 0, 'ожидался шаг навыков с !cancelled()')
  for (const step of loose) {
    const ref = String(step.if).match(/steps\.([\w-]+)\.outcome\s*==\s*'success'/)
    assert.ok(ref, `«${step.name}»: с !cancelled() нужно steps.<id>.outcome == 'success'`)
    assert.ok(ids.has(ref[1]), `«${step.name}»: нет шага с id ${ref[1]}`)
  }
})

/** Заглушка портала: отвечает по очереди из `replies`, считает запросы. */
async function portal(replies) {
  let calls = 0
  const at = []
  const server = createServer((req, res) => {
    const reply = replies[Math.min(calls, replies.length - 1)]
    calls++
    at.push(Date.now())
    res.writeHead(reply.status, reply.headers ?? { 'content-type': 'application/json' })
    res.end(reply.body ?? '')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/rest/1/${KEY}/`
  return { base, calls: () => calls, at, close: () => new Promise(resolve => server.close(resolve)) }
}

function runStep(hook) {
  return new Promise((resolve) => {
    const child = spawn('bash', ['-e', '-c', hookStep.run], { env: { ...process.env, B24_HOOK: hook } })
    let out = ''
    const collect = (chunk) => {
      out += chunk
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.on('close', code => resolve({ code, out }))
  })
}

const json = (status, body) => ({ status, body: JSON.stringify(body) })

test('живой вебхук — выход 0, один запрос', async () => {
  const p = await portal([json(200, { result: { ID: '1' } })])
  const { code, out } = await runStep(p.base)
  await p.close()
  assert.equal(code, 0, out)
  assert.equal(p.calls(), 1)
  assert.ok(!out.includes(KEY), 'ключ вебхука попал в вывод')
})

test('портал отверг вебхук (401, код строчными) — сразу ошибка с кодом, без повторов', async () => {
  const p = await portal([json(401, { error: 'expired_token' })])
  const { code, out } = await runStep(p.base)
  await p.close()
  assert.equal(code, 1)
  assert.equal(p.calls(), 1)
  assert.match(out, /::error::.*HTTP 401, expired_token.*B24_HOOK/)
  assert.ok(!out.includes(KEY), 'ключ вебхука попал в вывод')
})

test('тариф закрыл REST (403 FEATURE_NOT_AVAILABLE_ON_CURRENT_PLAN) — ошибка про тариф, а не «обновите вебхук»', async () => {
  const p = await portal([json(403, { error: 'FEATURE_NOT_AVAILABLE_ON_CURRENT_PLAN', error_description: 'Feature is not available on the current plan.' })])
  const { code, out } = await runStep(p.base)
  await p.close()
  assert.equal(code, 1)
  assert.equal(p.calls(), 1)
  assert.match(out, /::error::REST тестового портала недоступен на текущем тарифе \(HTTP 403, FEATURE_NOT_AVAILABLE_ON_CURRENT_PLAN\)/)
  assert.ok(!out.includes('обновите вебхук'), 'совет «обновите вебхук» при закрытом тарифе неверен')
  assert.ok(!out.includes(KEY), 'ключ вебхука попал в вывод')
})

test('редирект (портал закрыт) — сразу ошибка про перенаправление, переход не выполняется', async () => {
  const p = await portal([{ status: 302, headers: { location: 'http://127.0.0.1:1/elsewhere' } }])
  const { code, out } = await runStep(p.base)
  await p.close()
  assert.equal(code, 1)
  assert.equal(p.calls(), 1)
  assert.match(out, /::error::портал перенаправляет/)
})

test('редирект с кодом тарифа в теле — ошибка про перенаправление, не про тариф', async () => {
  const p = await portal([{ status: 302, headers: { 'location': 'http://127.0.0.1:1/elsewhere', 'content-type': 'application/json' }, body: JSON.stringify({ error: 'FEATURE_NOT_AVAILABLE_ON_CURRENT_PLAN' }) }])
  const { code, out } = await runStep(p.base)
  await p.close()
  assert.equal(code, 1)
  assert.equal(p.calls(), 1)
  assert.match(out, /::error::портал перенаправляет/)
  assert.ok(!out.includes('тарифе'), 'на редиректе сообщение про тариф неверно')
})

test('200 с HTML вместо REST — ошибка без повторов', async () => {
  const p = await portal([{ status: 200, headers: { 'content-type': 'text/html' }, body: '<html>portal closed</html>' }])
  const { code, out } = await runStep(p.base)
  await p.close()
  assert.equal(code, 1)
  assert.equal(p.calls(), 1)
  assert.match(out, /::error::портал ответил, но вебхук не принял/)
})

test('временный сбой (503) — повтор, затем успех', async () => {
  const p = await portal([json(503, { error: 'QUERY_LIMIT_EXCEEDED' }), json(200, { result: { ID: '1' } })])
  const { code, out } = await runStep(p.base)
  await p.close()
  assert.equal(code, 0, out)
  assert.equal(p.calls(), 2)
  assert.match(out, /Попытка 1: HTTP 503, QUERY_LIMIT_EXCEEDED/)
  // Пауза перед повтором: без неё три запроса уходят за доли секунды и ничего не дают.
  assert.ok(p.at[1] - p.at[0] >= 4_500, `повтор без паузы: ${p.at[1] - p.at[0]} мс`)
})

test('B24_HOOK не адрес — понятная ошибка, без запроса и без текста секрета', async () => {
  const { code, out } = await runStep(`not a url ${KEY}`)
  assert.equal(code, 1)
  assert.match(out, /::error::B24_HOOK не похож на адрес вебхука/)
  assert.ok(!out.includes(KEY), 'текст секрета попал в вывод')
})
