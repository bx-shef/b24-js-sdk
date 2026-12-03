import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findRefs, satisfies } from '../check-npm-refs.mjs'

test('находит ссылки в тексте и в package.json, пропускает link: и latest', () => {
  const text = 'pnpm add @bxshefby/b24jssdk@^3.3.0\n"@bxshefby/b24ui-nuxt": "2.18.0"\n"@bxshefby/b24jssdk": "latest"\n"x": "link:../a"'
  assert.deepEqual(findRefs(text), [
    { name: '@bxshefby/b24jssdk', range: '^3.3.0' },
    { name: '@bxshefby/b24ui-nuxt', range: '2.18.0' }
  ])
})

test('диапазоны: ^, ~, мажор, точная версия; пререлиз не подходит', () => {
  assert.equal(satisfies('3.3.0', '^3.3.0'), true)
  assert.equal(satisfies('3.2.0', '^3.3.0'), false)
  assert.equal(satisfies('4.0.0', '^3.3.0'), false)
  assert.equal(satisfies('3.3.4', '~3.3.0'), true)
  assert.equal(satisfies('3.4.0', '~3.3.0'), false)
  assert.equal(satisfies('3.9.1', '3'), true)
  assert.equal(satisfies('3.3.0', '3.3.0'), true)
  assert.equal(satisfies('3.3.1', '3.3.0'), false)
  assert.equal(satisfies('3.4.0-beta.1', '^3.3.0'), false)
  assert.equal(satisfies('0.6.2', '^0.6.0'), true)
  assert.equal(satisfies('0.7.0', '^0.6.0'), false)
  assert.equal(satisfies('0.0.3', '^0.0.3'), true)
  assert.equal(satisfies('0.0.4', '^0.0.3'), false)
})

test('точка в конце предложения не входит в версию; 3.x, >=3, latest пропускаются', () => {
  assert.deepEqual(findRefs('Поставьте @bxshefby/b24jssdk@3.3.0.'), [{ name: '@bxshefby/b24jssdk', range: '3.3.0' }])
  assert.deepEqual(findRefs('Поставьте @bxshefby/b24jssdk@3.'), [{ name: '@bxshefby/b24jssdk', range: '3' }])
  assert.deepEqual(findRefs('@bxshefby/b24jssdk@3.x и @bxshefby/b24jssdk@>=3 и @bxshefby/b24jssdk@latest'), [])
  assert.deepEqual(findRefs('@bxshefby/b24jssdk@3.4.0-beta.1'), [{ name: '@bxshefby/b24jssdk', range: '3.4.0-beta.1' }])
})
