import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildSkillsIndex, field } from '../../../docs/build/skills-index'

const root = resolve(__dirname, '../../..')

// #205: /.well-known/skills/index.json — каталог навыков SDK; он же сверяет навыки с документацией.
describe('индекс навыков', () => {
  const { skills } = buildSkillsIndex(resolve(root, 'skills'))
  const names = skills.map(skill => skill.name)

  it('у каждого навыка есть описание и SKILL.md, без node_modules', () => {
    expect(names.length).toBeGreaterThanOrEqual(7)
    for (const skill of skills) {
      expect(skill.description.length, skill.name).toBeGreaterThan(40)
      expect(skill.files, skill.name).toContain('SKILL.md')
      expect(skill.files.some(file => file.includes('node_modules')), skill.name).toBe(false)
    }
  })

  it('в публикуемых навыках нет служебных файлов (.env и т. п.): каталог отдаётся сайтом целиком', () => {
    for (const skill of skills) {
      expect(skill.files.filter(file => file.split('/').some(part => part.startsWith('.'))), skill.name).toEqual([])
    }
  })

  it('frontmatter: CRLF, кавычки, блоки > и |', () => {
    expect(field('---\r\nname: a\r\ndescription: "b c"\r\n---\r\n', 'name')).toBe('a')
    expect(field('---\r\nname: a\r\ndescription: "b c"\r\n---\r\n', 'description')).toBe('b c')
    expect(field('---\nname: a\ndescription: >\n  одна\n  строка\nother: x\n---\n', 'description')).toBe('одна строка')
    expect(field('---\nname: a\ndescription: |\n  1\n  2\n---\n', 'description')).toBe('1\n2')
    expect(field('нет frontmatter', 'name')).toBe('')
  })

  it('команда установки на странице «Навыки» называет все навыки', () => {
    const page = readFileSync(resolve(root, 'docs/content/docs/1.getting-started/7.ai/1.skills.md'), 'utf8')
    const command = page.split('\n').find(line => line.startsWith('npx skills add bx-shef/b24-js-sdk')) ?? ''
    expect([...command.matchAll(/--skill (\S+)/g)].map(m => m[1]).sort()).toEqual([...names].sort())
  })

  it('число рецептов в описаниях совпадает с примерами', () => {
    const recipes = skills.find(skill => skill.name === 'b24jssdk-recipes')!
    const count = recipes.files.filter(file => /^examples\/\d+-.*\.ts$/.test(file)).length
    const page = readFileSync(resolve(root, 'docs/content/docs/1.getting-started/7.ai/1.skills.md'), 'utf8')
    const agents = readFileSync(resolve(root, 'AGENTS.md'), 'utf8')
    expect(page).toContain(`| \`b24jssdk-recipes\` | ${count} `)
    expect(agents).toContain(`| \`b24jssdk-recipes\` | ${count} `)
  })
})
