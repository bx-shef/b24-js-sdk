import assert from 'node:assert/strict'
import test from 'node:test'
import { checkLink, extractLinks } from '../check-apidocs-links.mjs'

test('Markdown and JSDoc links, fragments, repeated URLs and other hosts', () => {
  assert.deepEqual([...extractLinks('[a](https://apidocs.bitrix24.com/a#x) {@link https://apidocs.bitrix24.com/a}. <https://apidocs.bitrix24.ru/b> https://apidocs.bitrix24.com.example/x')], [
    'https://apidocs.bitrix24.com/a', 'https://apidocs.bitrix24.ru/b'
  ])
})

test('temporary errors retry before succeeding and a missing page fails', async () => {
  const statuses = [503, 429, 200, 404]
  const request = async () => new Response(null, { status: statuses.shift() })
  const pause = async () => {}
  assert.equal(await checkLink('fixture', request, pause), undefined)
  assert.equal(await checkLink('fixture', request, pause), 'HTTP 404')
})

test('external redirect is reported without following it', async () => {
  const url = 'https://apidocs.bitrix24.com/a'
  const request = async (target, options) => {
    assert.equal(target, url)
    assert.equal(options.redirect, 'manual')
    return Response.redirect('https://example.org/')
  }
  assert.match(await checkLink(url, request, async () => {}), /за пределы справочника/)
})
