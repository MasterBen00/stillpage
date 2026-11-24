// The binding surface used by the API, shared by workerd and the SQLite tests.
export interface Statement {
  bind(...values: (string | number | null)[]): Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<{ meta?: { changes?: number } } | unknown>
}

export interface ImageObject {
  body: ReadableStream | null
  httpMetadata?: { contentType?: string }
}

export interface Env {
  DB: {
    prepare(sql: string): Statement
    batch<T>(statements: Statement[]): Promise<{ results: T[] }[]>
  }
  ASSETS: { fetch(request: Request): Response | Promise<Response> }
  IMAGES: {
    put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
    get(key: string): Promise<ImageObject | null>
    delete(keys: string | string[]): Promise<void>
  }
  PASSWORD_HASHER?: { getByName(name: string): { fetch(url: string, options: RequestInit): Promise<Response> } }
}

export interface User {
  id: string
  username: string
}
