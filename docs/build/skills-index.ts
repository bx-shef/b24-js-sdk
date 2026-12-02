import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

export interface SkillIndexEntry {
  name: string
  description: string
  files: string[]
}

const SKIP = new Set(['node_modules', '.turbo', 'dist'])

function filesOf(dir: string, root: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name) || entry.name.startsWith('.')) return []
    const full = join(dir, entry.name)
    return entry.isDirectory() ? filesOf(full, root) : [relative(root, full).split('\\').join('/')]
  })
}

/** Значение поля из frontmatter SKILL.md (одна строка, без кавычек вокруг). */
function field(source: string, key: string): string {
  const head = source.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''
  const value = head.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))?.[1]?.trim() ?? ''
  return value.replace(/^(['"])(.*)\1$/, '$2')
}

/**
 * Индекс навыков для /.well-known/skills/index.json (#205): каталог навыков skills/<имя>/SKILL.md
 * для установщиков, которые находят навыки по адресу сайта. Служебные навыки репозитория туда не входят —
 * в skills/ лежат только навыки SDK.
 */
export function buildSkillsIndex(skillsDir: string): { skills: SkillIndexEntry[] } {
  const skills = readdirSync(skillsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .flatMap((entry) => {
      const dir = join(skillsDir, entry.name)
      let source: string
      try {
        source = readFileSync(join(dir, 'SKILL.md'), 'utf8')
      } catch {
        return []
      }
      const name = field(source, 'name')
      if (name !== entry.name) {
        throw new Error(`skills/${entry.name}/SKILL.md: name «${name}» не совпадает с именем каталога`)
      }
      return [{ name, description: field(source, 'description'), files: filesOf(dir, dir).sort() }]
    })
    .sort((a, b) => a.name.localeCompare(b.name))
  return { skills }
}
