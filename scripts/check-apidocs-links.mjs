import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

export function extractLinks(text) {
  const links = new Set()
  for (const [match] of text.matchAll(/https?:\/\/apidocs\.bitrix24\.(?:com|ru)(?=\/|[\s<>)"'\x60]|$)(?:\/[^\s<>"'\x60)\]}]*)?/gi)) {
    const url = new URL(match.replace(/[.,;:]+$/, ''))
    url.hash = ''
    links.add(url.href)
  }
  return links
}

export async function checkLink(url, request = fetch, pause = setTimeout) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await request(url, { signal: AbortSignal.timeout(15000) })
      await response.body?.cancel()
      if (response.ok) return
      if (response.status !== 429 && response.status < 500) return 'HTTP ' + response.status
      if (attempt === 3) return 'HTTP ' + response.status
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
  for (const url of links) {
    const error = await checkLink(url)
    if (error) {
      console.error(url, error)
      process.exitCode = 1
    }
  }
}
