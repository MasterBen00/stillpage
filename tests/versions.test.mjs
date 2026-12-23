import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import worker, { PasswordHasher } from '../worker/index.ts'

const migration = name => readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8')
const minutes = 60_000

function setup({ migrated = true } = {}) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(migration('0001_stillpage.sql'))
  const migrate = () => sqlite.exec(migration('0002_stillpage_versions.sql'))
  if (migrated) migrate()
  const hasher = new PasswordHasher()
  const batches = []

  // Like D1, SQL errors surface when a statement runs, and a batch is one transaction.
  const statement = (sql, values = []) => ({
    sql,
    bind: (...next) => statement(sql, next),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
    exec: () => ({ results: sqlite.prepare(sql).all(...values) }),
  })
  const env = {
    DB: {
      prepare: sql => statement(sql),
      async batch(statements) {
        batches.push(statements.length)
        sqlite.exec('BEGIN')
        try {
          const results = statements.map(item => item.exec())
          sqlite.exec('COMMIT')
          return results
        } catch (error) {
          sqlite.exec('ROLLBACK')
          throw error
        }
      },
    },
    PASSWORD_HASHER: { getByName: () => ({ fetch: (url, options) => hasher.fetch(new Request(url, options)) }) },
  }

  async function request(path, { body, method, cookie, user } = {}) {
    const headers = new Headers()
    if (body) headers.set('Content-Type', 'application/json')
    if (cookie) headers.set('Cookie', cookie)
    if (user) headers.set('X-Stillpage-Account', user.id)
    const response = await worker.fetch(new Request('https://stillpage.baniamin.com' + path, {
      method: method ?? (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined,
    }), env)
    return { status: response.status, data: response.status === 204 ? null : await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  async function register(username) {
    const { data, cookie } = await request('/api/register', { body: { username, password: 'a safe pass phrase' } })
    return { user: data.user, cookie }
  }
  return { sqlite, request, register, migrate, batches, count: () => sqlite.prepare('SELECT COUNT(*) AS n FROM stillpage_versions').get().n }
}

const doc = text => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const body = text => ({ content: doc(text), plain: text, links: [] })

async function workspace(t, options) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T08:00:00Z') })
  const app = setup(options)
  const river = await app.register('river')
  const create = async (text, extra = {}) => {
    const id = randomUUID()
    assert.equal((await app.request('/api/pages', { ...river, body: { id, ...body(text), ...extra } })).status, 201)
    return id
  }
  const save = (id, text, version) => app.request('/api/pages/' + id, { ...river, method: 'PATCH', body: { ...body(text), ...(version ? { version } : {}) } })
  const versions = async id => (await app.request(`/api/pages/${id}/versions`, river)).data.versions
  const restore = (id, versionId, version, as = river) => app.request(`/api/pages/${id}/versions/${versionId}/restore`, { ...as, body: { version } })
  return { ...app, river, create, save, versions, restore, tick: ms => t.mock.timers.tick(ms) }
}

test('saving keeps the previous body at most once every 10 minutes', async t => {
  const { river, create, save, versions, request, tick, batches } = await workspace(t)
  const id = await create('one')
  tick(minutes)
  await save(id, 'two', 1)
  tick(9 * minutes)
  await save(id, 'three', 2)
  assert.equal((await versions(id)).length, 1)
  assert.equal(batches.length, 1, 'a save without a snapshot stays a single update')
  tick(minutes)
  await save(id, 'four', 3)

  const list = await versions(id)
  assert.equal(list.length, 2)
  assert.ok(list[0].id > list[1].id && list[0].saved_at > list[1].saved_at)
  assert.deepEqual(Object.keys(list[0]), ['id', 'saved_at'])
  const texts = await Promise.all(list.map(async v => (await request(`/api/pages/${id}/versions/${v.id}`, river)).data.version.content))
  assert.deepEqual(texts, [doc('three'), doc('one')])
})

test('a save that loses the version check, or changes no body, leaves no snapshot', async t => {
  const { river, create, save, request, count } = await workspace(t)
  const id = await create('one')
  assert.equal((await request('/api/pages/' + id, { ...river, method: 'PATCH', body: { title: 'Renamed' } })).status, 200)
  const stale = await save(id, 'stale', 1)
  assert.equal(stale.status, 409)
  assert.deepEqual(stale.data.page.content, doc('one'))
  assert.equal(count(), 0)
  assert.equal((await save(randomUUID(), 'missing page')).status, 404)
})

test('the snapshot and the save succeed or fail together', async t => {
  const { sqlite, river, create, save, request, count } = await workspace(t)
  const id = await create('one')
  sqlite.exec("CREATE TRIGGER fail BEFORE UPDATE ON stillpage_pages BEGIN SELECT RAISE(ABORT, 'boom'); END")
  t.mock.method(console, 'error', () => {})
  assert.equal((await save(id, 'two', 1)).status, 500)
  assert.equal(count(), 0)
  sqlite.exec('DROP TRIGGER fail')
  assert.deepEqual((await request('/api/pages/' + id, river)).data.page.content, doc('one'))
})

test('each page keeps its latest 20 versions', async t => {
  const { create, save, versions, tick, request, river } = await workspace(t)
  const id = await create('body 0')
  const other = await create('other')
  await save(other, 'other 2')
  for (let n = 1; n <= 23; n++) {
    tick(10 * minutes)
    assert.equal((await save(id, 'body ' + n, n)).status, 200)
  }
  const list = await versions(id)
  assert.equal(list.length, 20)
  assert.deepEqual((await request(`/api/pages/${id}/versions/${list[0].id}`, river)).data.version.content, doc('body 22'))
  assert.deepEqual((await request(`/api/pages/${id}/versions/${list[19].id}`, river)).data.version.content, doc('body 3'))
  assert.equal((await versions(other)).length, 1)
})

test('large versions are bounded per page and per account, and the newest always stays', async t => {
  const { sqlite, create, save, versions, tick } = await workspace(t)
  const id = await create('ক'.repeat(150_000)) // about 900 KB across content and plain
  for (let n = 1; n <= 4; n++) {
    tick(10 * minutes)
    assert.equal((await save(id, 'ক'.repeat(150_000), n)).status, 200)
  }
  assert.equal((await versions(id)).length, 2)

  const next = await create('small')
  sqlite.prepare('UPDATE stillpage_versions SET size = 24999990').run()
  await save(next, 'small 2')
  assert.equal((await versions(id)).length, 0)
  assert.equal((await versions(next)).length, 1)
})

test('restore keeps the current body as a version and uses the version check', async t => {
  const { river, create, save, versions, restore, request, tick, count } = await workspace(t)
  const linked = randomUUID()
  const id = await create('one', { links: [linked] })
  await save(id, 'two', 1)
  const [first] = await versions(id)

  assert.equal((await restore(id, first.id, 1)).status, 409)
  assert.equal((await restore(id, first.id)).status, 400)
  assert.equal(count(), 1)

  tick(minutes) // inside the 10-minute window: restoring still keeps the current body
  const restored = await restore(id, first.id, 2)
  assert.equal(restored.status, 200)
  assert.deepEqual(restored.data.page.content, doc('one'))
  assert.deepEqual(restored.data.page.links, [linked])
  assert.equal(restored.data.page.version, 3)
  const list = await versions(id)
  assert.equal(list.length, 2)
  assert.deepEqual((await request(`/api/pages/${id}/versions/${list[0].id}`, river)).data.version.content, doc('two'))
  assert.equal((await request('/api/search?q=one', river)).data.results.length, 1)
  assert.equal((await save(id, 'stale tab', 2)).status, 409)
})

test('restoring the oldest of 20 versions works even though it is then dropped', async t => {
  const { create, save, versions, restore, tick } = await workspace(t)
  const id = await create('body 0')
  for (let n = 1; n <= 20; n++) {
    tick(10 * minutes)
    await save(id, 'body ' + n, n)
  }
  const oldest = (await versions(id)).at(-1)
  assert.deepEqual((await restore(id, oldest.id, 21)).data.page.content, doc('body 0'))
  const after = await versions(id)
  assert.equal(after.length, 20)
  assert.ok(!after.some(version => version.id === oldest.id))
})

test('versions belong to one page of one account and never reach the public page', async t => {
  const { river, register, create, save, versions, restore, request, count } = await workspace(t)
  const sky = await register('sky')
  const id = await create('secret draft')
  const other = await create('other page')
  await save(id, 'public text', 1)
  const [version] = await versions(id)

  assert.equal((await request(`/api/pages/${id}/versions`, sky)).status, 404)
  assert.equal((await request(`/api/pages/${id}/versions/${version.id}`, sky)).status, 404)
  assert.equal((await restore(id, version.id, 2, sky)).status, 404)
  assert.equal((await request(`/api/pages/${id}/versions`)).status, 401)
  assert.equal((await request(`/api/pages/${other}/versions/${version.id}`, river)).status, 404)
  assert.equal((await restore(other, version.id, 1)).status, 404)
  assert.equal((await request(`/api/pages/${id}/versions/abc`, river)).status, 404)
  assert.equal(count(), 1)

  const { public_id } = (await request(`/api/pages/${id}/publish`, { ...river, body: { published: true } })).data.page
  const shared = await request('/api/public/' + public_id)
  assert.deepEqual(Object.keys(shared.data.page).sort(), ['content', 'cover', 'icon', 'title', 'updated_at'])
  assert.ok(!JSON.stringify(shared.data).includes('secret draft'))
  assert.equal((await request(`/api/public/${public_id}/versions`)).status, 401)
})

test('deleting a page permanently deletes versions of the page and its nested pages', async t => {
  const { river, create, save, request, count } = await workspace(t)
  const root = await create('root')
  const child = await create('child', { parent_id: root })
  const leaf = await create('leaf', { parent_id: child })
  const kept = await create('kept')
  for (const id of [root, child, leaf, kept]) await save(id, 'edited', 1)
  assert.equal(count(), 4)
  await request('/api/pages/' + root, { ...river, method: 'PATCH', body: { deleted: true } })
  assert.equal(count(), 4, 'Trash keeps versions')
  assert.equal((await request('/api/pages/' + root, { ...river, method: 'DELETE' })).status, 204)
  assert.equal(count(), 1)
})

test('before the migration, saving and deleting work and history says it is unavailable', async t => {
  const { river, create, save, request, restore, migrate, versions } = await workspace(t, { migrated: false })
  const id = await create('one')
  assert.equal((await save(id, 'two', 1)).status, 200)
  assert.equal((await save(id, 'stale', 1)).status, 409)
  for (const response of [
    await request(`/api/pages/${id}/versions`, river), await request(`/api/pages/${id}/versions/1`, river), await restore(id, 1, 2),
  ]) {
    assert.equal(response.status, 503)
    assert.equal(response.data.error, 'Version history is not available yet.')
  }
  const doomed = await create('doomed')
  await request('/api/pages/' + doomed, { ...river, method: 'PATCH', body: { deleted: true } })
  assert.equal((await request('/api/pages/' + doomed, { ...river, method: 'DELETE' })).status, 204)

  migrate()
  assert.equal((await save(id, 'three', 2)).status, 200)
  assert.equal((await versions(id)).length, 1)
})
