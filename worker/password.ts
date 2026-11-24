import { pbkdf2 } from '@noble/hashes/pbkdf2.js'
import { sha256 as sha256Digest } from '@noble/hashes/sha2.js'
import { jsonObject, requireMethod } from './http.ts'
import type { Env } from './types.ts'

const iterations = 600_000
const encoder = new TextEncoder()

export function hex(bytes: Uint8Array<ArrayBuffer>): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(value.length / 2)
  for (let index = 0; index < output.length; index += 1) {
    output[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return output
}

export async function sha256(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
}

function deriveHash(password: string, salt: string): string {
  // The deployed Workers Web Crypto runtime caps native PBKDF2 iterations.
  return hex(pbkdf2(sha256Digest, encoder.encode(password), fromHex(salt), { c: iterations, dkLen: 32 }))
}

export function hashesEqual(left: string, right: string): boolean {
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean }
  const a = fromHex(left)
  const b = fromHex(right)
  if (subtle.timingSafeEqual) return subtle.timingSafeEqual(a, b)
  // Node's Web Crypto test runtime lacks the Workers extension.
  let mismatch = a.length ^ b.length
  for (let index = 0; index < a.length; index += 1) mismatch |= (a[index] ?? 0) ^ (b[index] ?? 0)
  return mismatch === 0
}

export async function passwordHash(env: Env, username: string, password: string, salt: string): Promise<string> {
  if (!env.PASSWORD_HASHER) return deriveHash(password, salt)
  const shard = (await sha256(username)).slice(0, 1)
  const reply = await env.PASSWORD_HASHER.getByName(shard).fetch('https://password-hasher.internal/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, salt }),
  })
  if (!reply.ok) throw new Error('Password hashing failed.')
  return reply.text()
}

// Work that exceeds the Worker Free CPU budget runs in this internal binding.
// The Durable Object uses no storage and is never routed from a public URL.
export class PasswordHasher {
  async fetch(request: Request): Promise<Response> {
    requireMethod(request, 'POST')
    const { password, salt } = await jsonObject(request, 2624)
    if (typeof password !== 'string' || typeof salt !== 'string' || !/^[0-9a-f]{32}$/.test(salt)) {
      return new Response(null, { status: 400 })
    }
    return new Response(deriveHash(password, salt), { headers: { 'Cache-Control': 'no-store' } })
  }
}
