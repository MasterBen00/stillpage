import assert from 'node:assert/strict'
import test from 'node:test'
import { readRecentIds } from '../src/recent.ts'

test('recent visits tolerate malformed records and keep valid page IDs in visit order', () => {
  const a = '00000000-0000-0000-0000-000000000001'
  const b = '00000000-0000-0000-0000-000000000002'
  for (const raw of [null, 'null', '{}', '"one page"', '{']) assert.deepEqual(readRecentIds(raw), [])
  assert.deepEqual(readRecentIds(JSON.stringify([a, {}, b, a, '__proto__'])), [a, b])
  const ids = Array.from({ length: 18 }, (_, index) => '00000000-0000-0000-0000-' + String(index).padStart(12, '0'))
  assert.deepEqual(readRecentIds(JSON.stringify(ids)), ids.slice(0, 12))
})
