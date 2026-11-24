import { HttpError, jsonObject, response } from './http.ts'
import { hashesEqual, hex, passwordHash, sha256 } from './password.ts'
import type { Env, User } from './types.ts'

const encoder = new TextEncoder()
const dummySalt = 'a8d0ca84122d466494faa99066308380'
const dummyHash = '0'.repeat(64)
const sessionSeconds = 30 * 24 * 60 * 60
const rateWindowMs = 15 * 60 * 1000

interface PasswordAccount extends User {
  password_salt: string
  password_hash: string
}

interface SignedIn extends User { tokenHash: string }

function sessionCookie(url: URL, value: string, maxAge: number): string {
  const secure = url.protocol === 'https:'
  return cookieName(url) + '=' + value + '; Path=/; Max-Age=' + maxAge + '; HttpOnly'
    + (secure ? '; Secure' : '') + '; SameSite=Strict'
}

function cookieName(url: URL): string {
  // The prefix enforces a host-only cookie in production and dev over HTTPS.
  return url.protocol === 'https:' ? '__Host-stillpage_session' : 'stillpage_session'
}

async function requestTokenHash(request: Request, url: URL): Promise<string | undefined> {
  const prefix = cookieName(url) + '='
  const cookie = request.headers.get('Cookie')?.split(';').map(item => item.trim()).find(item => item.startsWith(prefix))
  const token = cookie?.slice(prefix.length)
  return token && /^[0-9a-f]{64}$/.test(token) ? sha256(token) : undefined
}

export async function signedIn(request: Request, url: URL, env: Env): Promise<SignedIn | null> {
  const tokenHash = await requestTokenHash(request, url)
  if (!tokenHash) return null
  const user = await env.DB.prepare(
    'SELECT accounts.id, accounts.username FROM sessions JOIN accounts ON accounts.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?',
  ).bind(tokenHash, Date.now()).first<User>()
  return user ? { ...user, tokenHash } : null
}

export function matchingAccount(request: Request, account: SignedIn | null): SignedIn {
  if (!account || request.headers.get('X-Stillpage-Account') !== account.id) {
    throw new HttpError(401, 'Sign in to continue.')
  }
  return account
}

async function claimAttempt(env: Env, key: string, now: number, allowed: number): Promise<void> {
  const goesThrough = await env.DB.prepare(`
    INSERT INTO auth_limits (key, resets_at, attempts)
    VALUES (?1, ?2, 1)
    ON CONFLICT (key) DO UPDATE SET
      resets_at = CASE WHEN auth_limits.resets_at <= ?3 THEN excluded.resets_at ELSE auth_limits.resets_at END,
      attempts = CASE WHEN auth_limits.resets_at <= ?3 THEN 1 ELSE auth_limits.attempts + 1 END
    WHERE auth_limits.resets_at <= ?3 OR auth_limits.attempts < ?4
    RETURNING attempts
  `).bind(key, now + rateWindowMs, now, allowed).first()
  if (!goesThrough) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.', { 'Retry-After': '900' })
}

async function checkRate(request: Request, env: Env, usernameKey: string, registering: boolean): Promise<void> {
  const now = Date.now()
  const ipAddress = request.headers.get('CF-Connecting-IP') ?? 'local'
  await claimAttempt(env, 'ip:' + await sha256(ipAddress), now, 40)
  await claimAttempt(env, 'name:' + usernameKey, now, 12)
  if (registering) await claimAttempt(env, 'register:' + await sha256(ipAddress), now, 8)

  // Reap expired keys in bounded batches during ordinary requests.
  if (crypto.getRandomValues(new Uint8Array(1))[0]! < 16) {
    await env.DB.prepare(`
      DELETE FROM auth_limits WHERE key IN (
        SELECT key FROM auth_limits WHERE resets_at <= ? ORDER BY resets_at LIMIT 80
      )
    `).bind(now).run()
  }
}

async function createSession(env: Env, url: URL, user: User, status: number): Promise<Response> {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  const now = Date.now()
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), user.id, now + sessionSeconds * 1000).run()
  if (crypto.getRandomValues(new Uint8Array(1))[0]! < 16) {
    await env.DB.prepare(`
      DELETE FROM sessions WHERE token_hash IN (
        SELECT token_hash FROM sessions WHERE expires_at <= ? ORDER BY expires_at LIMIT 80
      )
    `).bind(now).run()
  }
  return response({ user: { id: user.id, username: user.username } }, status, {
    'Set-Cookie': sessionCookie(url, token, sessionSeconds),
  })
}

export async function authenticate(request: Request, url: URL, env: Env, registering: boolean): Promise<Response> {
  const { username, password } = await jsonObject(request, 2624)
  const normalized = typeof username === 'string' ? username.trim() : ''
  if (!/^[a-z0-9_-]{3,32}$/i.test(normalized)) {
    throw new HttpError(400, 'Use 3–32 letters, numbers, underscores, or hyphens for your username.')
  }
  if (typeof password !== 'string' || password.length === 0 || password.length > 256 || encoder.encode(password).length > 512) {
    throw new HttpError(400, 'Enter a valid password.')
  }
  if (registering && ([...password].length < 15 || [...password].length > 128)) {
    throw new HttpError(400, 'Use a password with 15–128 characters.')
  }

  const usernameKey = normalized.toLowerCase()
  await checkRate(request, env, usernameKey, registering)
  if (registering) {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)))
    const hash = await passwordHash(env, usernameKey, password, salt)
    const user = await env.DB.prepare(`
      INSERT INTO accounts (id, username, username_key, password_salt, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (username_key) DO NOTHING RETURNING id, username
    `).bind(crypto.randomUUID(), normalized, usernameKey, salt, hash, Date.now()).first<User>()
    if (!user) throw new HttpError(409, 'That username is taken.')
    return createSession(env, url, user, 201)
  }

  const account = await env.DB.prepare('SELECT id, username, password_salt, password_hash FROM accounts WHERE username_key = ?')
    .bind(usernameKey).first<PasswordAccount>()
  const hash = await passwordHash(env, usernameKey, password, account?.password_salt ?? dummySalt)
  const valid = hashesEqual(hash, account?.password_hash ?? dummyHash)
  if (!account || !valid) throw new HttpError(401, 'The username or password is incorrect.')
  return createSession(env, url, account, 200)
}

export async function signOut(request: Request, url: URL, env: Env): Promise<Response> {
  const account = await signedIn(request, url, env)
  if (account) {
    matchingAccount(request, account)
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(account.tokenHash).run()
  }
  return response(null, 204, { 'Set-Cookie': sessionCookie(url, '', 0) })
}
