import assert from 'node:assert/strict'
import test from 'node:test'
import { bodyConflictAction, createDraftJournal, recoverDraftAsCopy } from '../src/draft-recovery.ts'

function browserStorage() {
  const items = new Map()
  return {
    get length() { return items.size },
    key: index => [...items.keys()][index] ?? null,
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: key => items.delete(key),
  }
}

const body = text => ({
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
  plain: text,
  links: [],
})
const draft = (id, text) => ({ id, title: 'Source page', body: body(text) })

test('a reload can recover the latest unsaved body only within its account and page', () => {
  const storage = browserStorage()
  const journal = createDraftJournal('river', 'source', storage)
  const local = draft('copy-a', 'local text')
  assert.equal(journal.write(local), true)
  const newer = draft('copy-a', 'typing continued while the save was in flight')
  journal.write(newer)

  assert.deepEqual(createDraftJournal('river', 'source', storage).list(), [newer])
  assert.deepEqual(createDraftJournal('sky', 'source', storage).list(), [])
  assert.deepEqual(createDraftJournal('river', 'another', storage).list(), [])
})

test('completing one save does not remove a different tab’s draft', () => {
  const storage = browserStorage()
  const journal = createDraftJournal('river', 'source', storage)
  const local = draft('copy-a', 'one tab')
  const other = draft('copy-b', 'another tab')
  journal.write(local)
  createDraftJournal('river', 'source', storage).write(other)
  journal.remove(local.id)
  assert.deepEqual(journal.list(), [other])
})

test('a failing browser storage write leaves the draft available for copying in memory', () => {
  const storage = browserStorage()
  storage.setItem = () => { throw new Error('Quota exceeded') }
  const journal = createDraftJournal('river', 'source', storage)
  const local = draft('copy-a', 'local text')
  assert.equal(journal.write(local), false)
  assert.deepEqual(createDraftJournal('river', 'source', storage).list(), [local])
  createDraftJournal('river', 'source', storage).remove(local.id)
  assert.deepEqual(journal.list(), [])
})

test('a full storage quota preserves the last durable draft until the latest edit saves', () => {
  const storage = browserStorage()
  const journal = createDraftJournal('river', 'source', storage)
  const first = draft('copy-a', 'last durable body')
  const second = draft('copy-b', 'latest text held in memory')
  journal.write(first)
  const setItem = storage.setItem
  storage.setItem = () => { throw new Error('Quota exceeded') }
  assert.equal(journal.write(second, first.id), false)
  assert.notEqual(storage.getItem('stillpage-draft:river:source:copy-a'), null)
  assert.deepEqual(journal.list(), [second])
  assert.equal(journal.inMemory(second.id), true)

  storage.setItem = setItem
  const third = draft('copy-c', 'latest durable body')
  assert.equal(journal.write(third, second.id), true)
  assert.equal(storage.getItem('stillpage-draft:river:source:copy-a'), null)
  assert.deepEqual(journal.list(), [third])
})

test('metadata-only conflicts retry, identical remote content counts as saved, and divergent bodies need recovery', () => {
  const base = JSON.stringify(body('earlier').content)
  const local = body('local').content
  assert.equal(bodyConflictAction(base, body('earlier').content, local), 'retry')
  assert.equal(bodyConflictAction(base, local, local), 'saved')
  assert.equal(bodyConflictAction(base, body('remote').content, local), 'recover')
})

test('retry after a lost response returns the existing private copy and preserves its body', async () => {
  const local = draft('copy-a', 'the unsaved body')
  const copies = new Map()
  let calls = 0
  const adapter = {
    async create(input) {
      calls++
      if (copies.has(input.id)) throw Object.assign(new Error('Already exists'), { status: 409 })
      const saved = { ...input, public_id: null, deleted_at: null }
      copies.set(input.id, saved)
      throw new Error('Response lost')
    },
    async find(id) { return copies.get(id) },
  }
  await assert.rejects(recoverDraftAsCopy(local, adapter), /Response lost/)
  const copy = await recoverDraftAsCopy(local, adapter)
  assert.equal(calls, 2)
  assert.equal(copies.size, 1)
  assert.deepEqual(copies.get(copy.id).content, local.body.content)
  assert.equal(copies.get(copy.id).plain, local.body.plain)
  assert.equal(copy.public_id, null)
  assert.match(copy.title, /draft copy/)
})

test('an uncertain copy can be recovered at the page limit, while a fresh draft keeps the original error', async () => {
  const limit = Object.assign(new Error('Page limit reached'), { status: 403 })
  const missing = Object.assign(new Error('Page missing'), { status: 404 })
  const adapter = {
    async create() { throw limit },
    async find(id) {
      if (id === 'copy-a') return { id, title: 'Already copied', content: body('copied').content, public_id: null, deleted_at: null }
      throw missing
    },
  }
  assert.equal((await recoverDraftAsCopy(draft('copy-a', 'copied'), adapter)).id, 'copy-a')
  await assert.rejects(recoverDraftAsCopy(draft('copy-b', 'fresh'), adapter), error => error === limit)
})

test('an unrelated or shared page cannot satisfy a recovery retry', async () => {
  const collision = Object.assign(new Error('Already exists'), { status: 409 })
  const local = draft('copy-a', 'local')
  for (const existing of [
    { content: body('different').content, public_id: null, deleted_at: null },
    { content: local.body.content, public_id: 'public-link', deleted_at: null },
    { content: local.body.content, public_id: null, deleted_at: 100 },
  ]) {
    await assert.rejects(recoverDraftAsCopy(local, {
      async create() { throw collision },
      async find() { return { id: local.id, ...existing } },
    }), error => error === collision)
  }
})
