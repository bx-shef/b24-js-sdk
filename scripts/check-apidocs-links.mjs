import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

export function extractLinks(text) {
  const links = new Set()
  for (const [match] of text.matchAll(/https?:\/\/apidocs\.bitrix24\.(?:com|ru)(?=[/\s<>)"'\x60]|$)(?:\/[^\s<>"'\x60)\]}]*)?/gi)) {
    const url = new URL(match.replace(/[.,;:]+$/, ''))
    url.hash = ''
    links.add(url.href)
  }
  return links
}

async function getStatus(url, request) {
  const signal = AbortSignal.timeout(15000)
  for (let hop = 0; hop <= 5; hop++) {
    const response = await request(url, { signal, redirect: 'manual' })
    await response.body?.cancel()
    if (![301, 302, 303, 307, 308].includes(response.status)) return response.status
    const location = response.headers.get('location')
    if (!location) throw new Error('Редирект без Location')
    const next = new URL(location, url)
    if (!['https://apidocs.bitrix24.com', 'https://apidocs.bitrix24.ru'].includes(next.origin) || next.username || next.password) {
      throw new Error('Редирект за пределы справочника')
    }
    url = next.href
  }
  throw new Error('Слишком много редиректов')
}

export async function checkLink(url, request = fetch, pause = setTimeout) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const status = await getStatus(url, request)
      if (status >= 200 && status < 300) return
      if (attempt === 3 || (status !== 429 && status < 500)) return 'HTTP ' + status
    } catch (error) {
      if (attempt === 3) return error.message
    }
    await pause(1000 * attempt)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'docs/content', 'skills', 'packages/jssdk/src', '.github'], { encoding: 'utf8' })
  const links = new Set()
  for (const file of files.split('\0').filter(Boolean)) {
    for (const link of extractLinks(readFileSync(file, 'utf8'))) links.add(link)
  }
  if (!links.size) throw new Error('Не найдено ссылок на справочник')
  console.log('Проверяем адресов:', links.size)
  const queue = links.values()
  async function worker() {
    for (const url of queue) {
      const error = await checkLink(url)
      if (error) {
        console.error(url, error)
        process.exitCode = 1
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
}
