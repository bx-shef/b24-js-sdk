// @ts-expect-error virtual module from nuxt.config.ts (nitro.virtual)
import skillsIndex from '#skills-index'

/** Каталог навыков SDK для установщиков по адресу сайта (#205). Файлы навыков — рядом, /.well-known/skills/<имя>/… */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'Content-Type', 'application/json; charset=utf-8')
  return skillsIndex
})
