export class HttpError extends Error {
  readonly status: number
  readonly headers: HeadersInit | undefined

  constructor(status: number, message: string, headers?: HeadersInit) {
    super(message)
    this.status = status
    this.headers = headers
  }
}

export function response(data: unknown, status = 200, headers?: HeadersInit): Response {
  const options = { status, headers: new Headers(headers) }
  options.headers.set('Cache-Control', 'no-store')
  options.headers.set('X-Content-Type-Options', 'nosniff')
  return status === 204 ? new Response(null, options) : Response.json(data, options)
}

export function requireMethod(request: Request, ...methods: string[]): void {
  if (!methods.includes(request.method)) {
    throw new HttpError(405, 'This method is unavailable.', { Allow: methods.join(', ') })
  }
}

export function protectOrigin(request: Request, url: URL): void {
  const origin = request.headers.get('Origin')
  const crossSite = request.headers.get('Sec-Fetch-Site') === 'cross-site'
  if (crossSite || (origin !== null && origin !== url.origin)) {
    throw new HttpError(403, 'This request must come from Stillpage.')
  }
}

export async function jsonObject(request: Request, limit: number): Promise<Record<string, unknown>> {
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new HttpError(415, 'Send this request as JSON.')
  }
  if (Number(request.headers.get('Content-Length')) > limit) {
    throw new HttpError(413, 'This request is too large.')
  }
  if (!request.body) throw new HttpError(400, 'Request data is missing.')

  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts: string[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) throw new HttpError(413, 'This request is too large.')
      parts.push(decoder.decode(value, { stream: true }))
    }
    parts.push(decoder.decode())
    const value: unknown = JSON.parse(parts.join(''))
    if (record(value)) return value
    throw new HttpError(400, 'Request data must be a JSON object.')
  } catch (error) {
    void reader.cancel().catch(() => {})
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'The request contains invalid JSON.')
  } finally {
    reader.releaseLock()
  }
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
