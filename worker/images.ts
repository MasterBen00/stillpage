import { HttpError, response } from './http.ts'
import type { Env } from './types.ts'

const types: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif',
}
const maxBytes = 5 * 1024 * 1024
const quotaBytes = 250 * 1024 * 1024

async function readLimited(request: Request): Promise<ArrayBuffer> {
  if (Number(request.headers.get('Content-Length')) > maxBytes) throw new HttpError(413, 'Images can be up to 5 MB.')
  if (!request.body) throw new HttpError(400, 'Choose an image to upload.')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      void reader.cancel().catch(() => {})
      throw new HttpError(413, 'Images can be up to 5 MB.')
    }
    chunks.push(value)
  }
  const output = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength }
  return output.buffer
}

// SVG is excluded: it can carry script, and uploads are served from the app's own origin.
export async function uploadImage(request: Request, env: Env, userId: string): Promise<Response> {
  const type = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() ?? ''
  const extension = types[type]
  if (!extension) throw new HttpError(415, 'Upload a PNG, JPEG, GIF, WebP or AVIF image.')
  const data = await readLimited(request)
  if (!data.byteLength) throw new HttpError(400, 'The image is empty.')

  const used = await env.DB.prepare('SELECT COALESCE(SUM(size), 0) AS total FROM stillpage_images WHERE user_id = ?')
    .bind(userId).first<{ total: number }>()
  if ((used?.total ?? 0) + data.byteLength > quotaBytes) throw new HttpError(403, 'You have reached the 250 MB image limit.')

  const key = crypto.randomUUID() + '.' + extension
  await env.IMAGES.put(key, data, { httpMetadata: { contentType: type } })
  await env.DB.prepare('INSERT INTO stillpage_images (key, user_id, content_type, size, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(key, userId, type, data.byteLength, Date.now()).run()
  return response({ url: '/api/images/' + key }, 201)
}

// Image keys are random and unguessable, so published pages can show them without a session.
export async function serveImage(env: Env, key: string): Promise<Response> {
  if (!/^[0-9a-f-]{36}\.(png|jpg|gif|webp|avif)$/.test(key)) throw new HttpError(404, 'Image not found.')
  const object = await env.IMAGES.get(key)
  if (!object?.body) throw new HttpError(404, 'Image not found.')
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  })
}
