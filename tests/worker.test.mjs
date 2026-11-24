import assert from 'node:assert/strict'
import { pbkdf2Sync, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import worker, { PasswordHasher } from '../worker/index.ts'

const stillnoteSchema = readFileSync(new URL('./stillnote-accounts.sql', import.meta.url), 'utf8')
const stillpageSchema = readFileSync(new URL('../migrations/0001_stillpage.sql', import.meta.url), 'utf8')

function setup({ withStillnote = true } = {}) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  // Production order: Stillnote created the shared tables first, then Stillpage's migration runs.
  if (withStillnote) sqlite.exec(stillnoteSchema)
  sqlite.exec(stillpageSchema)
  const hasher = new PasswordHasher()
  const objects = new Map()

  const env = {
    DB: {
      prepare(sql) {
        const statement = sqlite.prepare(sql)
        const bound = (values = []) => ({
          bind: (...next) => bound(next),
          first: async () => statement.get(...values) ?? null,
          all: async () => ({ results: statement.all(...values) }),
          run: async () => ({ meta: { changes: Number(statement.run(...values).changes) } }),
        })
        return bound()
      },
      async batch() { throw new Error('unused') },
    },
    ASSETS: { fetch: () => new Response('Stillpage') },
    IMAGES: {
      async put(key, value, options) { objects.set(key, { value, type: options?.httpMetadata?.contentType }) },
      async get(key) {
        const item = objects.get(key)
        return item ? { body: new Response(item.value).body, httpMetadata: { contentType: item.type } } : null
      },
      async delete(key) { objects.delete(key) },
    },
    PASSWORD_HASHER: { getByName: () => ({ fetch: (url, options) => hasher.fetch(new Request(url, options)) }) },
  }

  function request(path, { body, raw, type, method, cookie, user } = {}) {
    const headers = new Headers()
    if (body) headers.set('Content-Type', 'application/json')
    if (type) headers.set('Content-Type', type)
    if (cookie) headers.set('Cookie', cookie)
    if (user) headers.set('X-Stillpage-Account', user.id)
    return worker.fetch(new Request('https://stillpage.baniamin.com' + path, {
      method: method ?? (body || raw ? 'POST' : 'GET'), headers, body: raw ?? (body ? JSON.stringify(body) : undefined),
    }), env)
  }

  async function signIn(path, username, password = 'a safe pass phrase') {
    const response = await request(path, { body: { username, password } })
    assert.ok(response.ok, `${path} returned ${response.status}`)
    const { user } = await response.json()
    return { user, cookie: response.headers.get('set-cookie').split(';')[0] }
  }

  return { sqlite, request, objects, signIn, register: name => signIn('/api/register', name) }
}

const page = (overrides = {}) => ({ id: randomUUID(), title: 'Untitled', ...overrides })

test('a Stillnote account signs in to Stillpage with the same username and password', async () => {
  const { sqlite, signIn, request } = setup()
  const salt = '00112233445566778899aabbccddeeff'
  const hash = pbkdf2Sync('shared across both apps', Buffer.from(salt, 'hex'), 600_000, 32, 'sha256').toString('hex')
  sqlite.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?)').run('stillnote-user', 'River', 'river', salt, hash, 1)

  const account = await signIn('/api/login', 'RIVER', 'shared across both apps')
  assert.deepEqual(account.user, { id: 'stillnote-user', username: 'River' })
  assert.match(account.cookie, /^__Host-stillpage_session=/)
  assert.equal((await request('/api/register', { body: { username: 'river', password: 'another long password' } })).status, 409)
})

test('the migration also works on a fresh database without Stillnote tables', async () => {
  const { register, request } = setup({ withStillnote: false })
  const account = await register('fresh')
  assert.equal((await request('/api/pages', account)).status, 200)
})

test('pages nest, update with version checks, and stay private to their owner', async () => {
  const { register, request } = setup()
  const river = await register('river')
  const sky = await register('sky')

  const parent = page({ title: 'Projects' })
  const created = await request('/api/pages', { ...river, body: parent })
  assert.equal(created.status, 201)
  const child = page({ parent_id: parent.id, title: 'Roadmap', content: { type: 'doc', content: [{ type: 'paragraph' }] } })
  assert.equal((await request('/api/pages', { ...river, body: child })).status, 201)
  assert.equal((await request('/api/pages', { ...sky, body: page({ parent_id: parent.id }) })).status, 400)

  const list = await (await request('/api/pages', river)).json()
  assert.deepEqual(list.pages.map(item => item.title), ['Projects', 'Roadmap'])
  assert.equal(list.pages[0].content, undefined)
  assert.deepEqual((await (await request('/api/pages', sky)).json()).pages, [])
  assert.equal((await request('/api/pages/' + child.id, sky)).status, 404)

  const full = (await (await request('/api/pages/' + child.id, river)).json()).page
  const saved = await request('/api/pages/' + child.id, { ...river, method: 'PATCH', body: { title: 'Roadmap v2', version: full.version } })
  assert.equal(saved.status, 200)
  const stale = await request('/api/pages/' + child.id, { ...river, method: 'PATCH', body: { title: 'Old tab', version: full.version } })
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).page.title, 'Roadmap v2')

  const loop = await request('/api/pages/' + parent.id, { ...river, method: 'PATCH', body: { parent_id: child.id } })
  assert.equal(loop.status, 400)
  assert.equal((await request('/api/pages/' + child.id, { ...river, method: 'PATCH', body: { cover: 'javascript:alert(1)' } })).status, 400)
})

test('only trashed pages can be deleted, and deletion removes the whole subtree', async () => {
  const { register, request, sqlite } = setup()
  const river = await register('river')
  const root = page()
  const leaf = page({ parent_id: root.id })
  await request('/api/pages', { ...river, body: root })
  await request('/api/pages', { ...river, body: leaf })

  assert.equal((await request('/api/pages/' + root.id, { ...river, method: 'DELETE' })).status, 400)
  const trashed = await (await request('/api/pages/' + root.id, { ...river, method: 'PATCH', body: { deleted: true } })).json()
  assert.equal(typeof trashed.page.deleted_at, 'number')
  assert.equal((await request('/api/pages/' + root.id, { ...river, method: 'DELETE' })).status, 204)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM stillpage_pages').get().n, 0)
})

test('published pages are readable without a session until unpublished or trashed', async () => {
  const { register, request } = setup()
  const river = await register('river')
  const item = page({ title: 'Public notes' })
  await request('/api/pages', { ...river, body: item })

  const first = (await (await request(`/api/pages/${item.id}/publish`, { ...river, body: { published: true } })).json()).page
  const again = (await (await request(`/api/pages/${item.id}/publish`, { ...river, body: { published: true } })).json()).page
  assert.equal(first.public_id, again.public_id)
  const shared = await request('/api/public/' + first.public_id)
  assert.equal((await shared.json()).page.title, 'Public notes')

  await request(`/api/pages/${item.id}/publish`, { ...river, body: { published: false } })
  assert.equal((await request('/api/public/' + first.public_id)).status, 404)
})

test('search matches titles and body text and escapes wildcards', async () => {
  const { register, request } = setup()
  const river = await register('river')
  await request('/api/pages', { ...river, body: page({ title: 'Groceries', plain: 'apples and 100% oat milk' }) })
  await request('/api/pages', { ...river, body: page({ title: 'Oat recipes' }) })
  const hits = async q => (await (await request('/api/search?q=' + encodeURIComponent(q), river)).json()).results
  assert.deepEqual((await hits('oat')).map(item => item.title), ['Oat recipes', 'Groceries'])
  assert.deepEqual((await hits('100%')).map(item => item.title), ['Groceries'])
  assert.deepEqual(await hits('_'), [])
})

test('images upload with type and size checks and are served by their random key', async () => {
  const { register, request } = setup()
  const river = await register('river')
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3])
  assert.equal((await request('/api/images', { ...river, raw: png, type: 'image/svg+xml' })).status, 415)
  assert.equal((await request('/api/images', { raw: png, type: 'image/png' })).status, 401)
  const uploaded = await request('/api/images', { ...river, raw: png, type: 'image/png' })
  assert.equal(uploaded.status, 201)
  const { url } = await uploaded.json()
  const served = await request(url)
  assert.equal(served.headers.get('content-type'), 'image/png')
  assert.deepEqual(new Uint8Array(await served.arrayBuffer()), png)
  const big = new Uint8Array(5 * 1024 * 1024 + 1)
  assert.equal((await request('/api/images', { ...river, raw: big, type: 'image/png' })).status, 413)
})

test('cross-site requests and requests without the account header are rejected', async () => {
  const { register, request } = setup()
  const river = await register('river')
  assert.equal((await request('/api/pages', { cookie: river.cookie })).status, 401)
  const forged = await worker.fetch(new Request('https://stillpage.baniamin.com/api/pages', {
    headers: { Origin: 'https://evil.example', Cookie: river.cookie, 'X-Stillpage-Account': river.user.id },
  }), {})
  assert.equal(forged.status, 403)
})
