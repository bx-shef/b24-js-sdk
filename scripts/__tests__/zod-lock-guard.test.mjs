#!/usr/bin/env node
// GHSA-mrhx-c7xc-m3w5 (zod <4.6.6) has no fix on zod 3, so pnpm-workspace.yaml moves the whole
// tree to zod 4 with an override, and the advisory is NOT in auditConfig.ignoreGhsas any more —
// `pnpm audit` guards it itself. This test only pins the shape: the override is in place and the
// lock holds no zod below 4.6.6 (in particular no zod 3 pulled back in by @nuxt/content).
//
// Run with: node --test scripts/__tests__/zod-lock-guard.test.mjs

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
const lock = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8')
const workspace = readFileSync(join(ROOT, 'pnpm-workspace.yaml'), 'utf8')

const zodVersions = [...new Set([...lock.matchAll(/^ {2}zod@(\d+)\.(\d+)\.(\d+):/gm)].map(m => m.slice(1, 4).map(Number)))]

test('the lock lists zod versions at all (the pattern still matches)', () => {
  assert.ok(zodVersions.length > 0)
})

test('no zod below 4.6.6 in the lock', () => {
  for (const [major, minor, patch] of zodVersions) {
    assert.ok(major >= 4, `zod@${major}.${minor}.${patch}: the tree must be on zod 4`)
    const below = minor < 6 || (minor === 6 && patch < 6)
    assert.ok(!below, `zod@${major}.${minor}.${patch} is vulnerable to GHSA-mrhx-c7xc-m3w5`)
  }
})

test('the zod 4 override is in place', () => {
  assert.match(workspace, /^ {2}'zod@<4\.6\.6': '>=4\.6\.6 <5'$/m)
  assert.ok(!/ignoreGhsas[\s\S]*GHSA-mrhx-c7xc-m3w5/.test(workspace), 'GHSA-mrhx-c7xc-m3w5 must not be hidden in ignoreGhsas')
})
