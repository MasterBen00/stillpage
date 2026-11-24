import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyView, convertValue, matches, normalize } from '../src/database/db.ts'

const properties = [
  { id: 'status', name: 'Status', type: 'select', options: [{ id: 'todo', name: 'Todo', color: 'gray' }, { id: 'done', name: 'Done', color: 'green' }] },
  { id: 'tags', name: 'Tags', type: 'multi_select', options: [{ id: 'a', name: 'Alpha', color: 'blue' }, { id: 'b', name: 'Beta', color: 'red' }] },
  { id: 'points', name: 'Points', type: 'number' },
  { id: 'due', name: 'Due', type: 'date' },
  { id: 'ok', name: 'OK', type: 'checkbox' },
]
const row = (title, props, position = 0) => ({ id: title, title, props, position, created_at: position })
const rows = [
  row('Write docs', { status: 'todo', tags: ['a'], points: 3, due: '2026-12-01' }, 1),
  row('Ship', { status: 'done', tags: ['a', 'b'], points: 8, ok: true }, 2),
  row('Plan', { status: null, points: null, due: '2026-11-01' }, 3),
]
const view = (filters = [], sorts = []) => ({ id: 'v', name: 'v', type: 'table', filters, sorts })

test('filters match by property type and ignore unfinished filters', () => {
  const titles = filters => applyView([...rows], view(filters), properties).map(r => r.title)
  assert.deepEqual(titles([{ id: '1', prop: 'status', op: 'equals', value: 'done' }]), ['Ship'])
  assert.deepEqual(titles([{ id: '1', prop: 'tags', op: 'contains', value: 'b' }]), ['Ship'])
  assert.deepEqual(titles([{ id: '1', prop: 'points', op: 'gt', value: '4' }]), ['Ship'])
  assert.deepEqual(titles([{ id: '1', prop: 'due', op: 'lt', value: '2026-11-15' }]), ['Plan'])
  assert.deepEqual(titles([{ id: '1', prop: 'ok', op: 'checked' }]), ['Ship'])
  assert.deepEqual(titles([{ id: '1', prop: 'status', op: 'is_empty' }]), ['Plan'])
  assert.deepEqual(titles([{ id: '1', prop: 'title', op: 'contains', value: 'DOC' }]), ['Write docs'])
  assert.deepEqual(titles([{ id: '1', prop: 'title', op: 'contains', value: '' }]), ['Write docs', 'Ship', 'Plan'])
  assert.equal(matches(rows[0], { id: '1', prop: 'deleted-prop', op: 'equals', value: 'x' }, properties), true)
})

test('sorts keep empty values last in both directions', () => {
  const sortBy = (prop, dir) => applyView([...rows], view([], [{ prop, dir }]), properties).map(r => r.title)
  assert.deepEqual(sortBy('points', 'asc'), ['Write docs', 'Ship', 'Plan'])
  assert.deepEqual(sortBy('points', 'desc'), ['Ship', 'Write docs', 'Plan'])
  assert.deepEqual(sortBy('status', 'asc'), ['Write docs', 'Ship', 'Plan'])
  assert.deepEqual(sortBy('title', 'asc'), ['Plan', 'Ship', 'Write docs'])
})

test('values convert sensibly when a property changes type', () => {
  assert.equal(convertValue('42 apples', { id: 't', name: 't', type: 'text' }, 'number'), 42)
  assert.deepEqual(convertValue('todo', properties[0], 'multi_select'), ['todo'])
  assert.equal(convertValue(['b', 'a'], properties[1], 'select'), 'b')
  assert.equal(convertValue('done', properties[0], 'text'), 'Done')
  assert.equal(convertValue('yes', { id: 't', name: 't', type: 'text' }, 'checkbox'), true)
  assert.equal(convertValue('next week', { id: 't', name: 't', type: 'text' }, 'date'), null)
})

test('normalize fills in missing views and filter lists', () => {
  const schema = normalize({ properties: [], views: [{ id: 'x', name: 'X', type: 'board' }] })
  assert.deepEqual(schema.views[0].filters, [])
  assert.equal(normalize({}).views[0].type, 'table')
})
