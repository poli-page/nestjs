/**
 * The example app's demo routes take `project`, `template` and `name` (and, for thumbnails,
 * `width` and `format`) from the query. The real `AppModule` runs against a local HTTP server
 * that stands in for the Poli Page API and records what the SDK sends.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { INestApplication, Type } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import request from 'supertest'

const API_KEY = 'pp_sandbox_0123456789abcdef0123456789abcdef'
const APP_MODULE = resolve(__dirname, '../../example-app/src/app.module')

interface Recorded {
  method: string
  path: string
  body: unknown
}

interface Reply {
  status: number
  json?: unknown
  text?: string
  contentType?: string
  headers?: Record<string, string>
}

const PDF_BYTES = '%PDF-1.7 demo'
const DESCRIPTOR = { id: 'doc_1', presignedPdfUrl: 'https://files.example/doc_1.pdf' }

let server: Server
let recorded: Recorded[]
let reply: (req: Recorded) => Reply
let app: INestApplication
let savedEnv: Record<string, string | undefined>
let outputDir: string

/** Where the stand-in API serves the rendered PDF the SDK downloads after `POST /v1/render`. */
function fileUrl(): string {
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/files`
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((done) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      done(text === '' ? undefined : (JSON.parse(text) as unknown))
    })
  })
}

beforeEach(async () => {
  recorded = []
  reply = (req) =>
    req.path.includes('/thumbnails')
      ? { status: 200, json: { thumbnails: [] } }
      : req.path === '/v1/documents'
        ? { status: 200, json: DESCRIPTOR }
        : req.path === '/v1/render'
          ? { status: 200, json: { ...DESCRIPTOR, presignedPdfUrl: `${fileUrl()}/doc_1.pdf` } }
        : { status: 200, text: PDF_BYTES, contentType: 'application/pdf' }
  server = createServer((req, res) => {
    void readBody(req).then((body) => {
      const entry = { method: req.method ?? '', path: req.url ?? '', body }
      recorded.push(entry)
      const answer = reply(entry)
      res.writeHead(answer.status, {
        'content-type': answer.contentType ?? 'application/json',
        ...answer.headers,
      })
      res.end(answer.text ?? JSON.stringify(answer.json ?? {}))
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo

  savedEnv = {
    POLI_PAGE_API_KEY: process.env.POLI_PAGE_API_KEY,
    POLI_PAGE_BASE_URL: process.env.POLI_PAGE_BASE_URL,
    DEMO_OUTPUT_DIR: process.env.DEMO_OUTPUT_DIR,
  }
  process.env.POLI_PAGE_API_KEY = API_KEY
  outputDir = mkdtempSync(join(tmpdir(), 'demo-output-'))
  process.env.DEMO_OUTPUT_DIR = outputDir
  process.env.POLI_PAGE_BASE_URL = `http://127.0.0.1:${port}`

  const loaded = (await import(APP_MODULE)) as { AppModule: Type<unknown> }
  const moduleRef = await Test.createTestingModule({ imports: [loaded.AppModule] }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.init()
})

afterEach(async () => {
  await app.close()
  server.closeAllConnections()
  await new Promise<void>((done) => server.close(() => done()))
  rmSync(outputDir, { recursive: true, force: true })
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

/** The bodies the SDK sent to the API (requests that carry one). */
function sentInputs(): unknown[] {
  return recorded.filter((r) => r.body !== undefined).map((r) => r.body)
}

const DEFAULT_INPUT = {
  project: 'getting-started',
  template: 'welcome',
  data: { name: 'SDK Demo' },
}

describe('render and document creation routes', () => {
  const routes = [
    { label: 'GET /render/pdf', method: 'get', path: '/render/pdf' },
    { label: 'GET /render/stream', method: 'get', path: '/render/stream' },
    { label: 'POST /documents', method: 'post', path: '/documents' },
  ] as const

  describe.each(routes)('$label', ({ method, path }) => {
    it('sends the default input when there is no parameter', async () => {
      await request(app.getHttpServer())[method](path).buffer(true)
      expect(sentInputs()).toEqual([DEFAULT_INPUT])
    })

    it('sends `name` as data.name', async () => {
      await request(app.getHttpServer())[method](`${path}?name=Ada`).buffer(true)
      expect(sentInputs()).toEqual([{ ...DEFAULT_INPUT, data: { name: 'Ada' } }])
    })

    it('sends `project` and `template`', async () => {
      await request(app.getHttpServer())
        [method](`${path}?project=other-project&template=invoice`)
        .buffer(true)
      expect(sentInputs()).toEqual([
        { project: 'other-project', template: 'invoice', data: { name: 'SDK Demo' } },
      ])
    })

    it.each([
      { label: 'repeated name', query: 'name=a&name=b' },
      { label: 'repeated template', query: 'template=a&template=b' },
      { label: 'repeated project', query: 'project=a&project=b' },
    ])('answers 400 with a JSON body for a $label', async ({ query }) => {
      const res = await request(app.getHttpServer())[method](`${path}?${query}`)
      expect(res.status).toBe(400)
      expect(res.headers['content-type']).toMatch(/application\/json/)
      expect(res.body).toMatchObject({ statusCode: 400 })
      expect(recorded).toEqual([])
    })

    it('keeps the default for an empty parameter', async () => {
      await request(app.getHttpServer())[method](`${path}?name=&template=`).buffer(true)
      expect(sentInputs()).toEqual([DEFAULT_INPUT])
    })
  })

  it.each([
    { path: '/render/pdf', query: '', filename: 'welcome.pdf' },
    { path: '/render/pdf', query: '?template=invoice', filename: 'invoice.pdf' },
    { path: '/render/stream', query: '?template=my-invoice_2', filename: 'my-invoice_2.pdf' },
    { path: '/render/pdf', query: '?template=a%22b', filename: 'welcome.pdf' },
  ])('names the PDF $filename for $path$query', async ({ path, query, filename }) => {
    const res = await request(app.getHttpServer()).get(`${path}${query}`).buffer(true)
    expect(res.headers['content-disposition']).toContain(`filename="${filename}"`)
  })

  it.each([
    { query: '', filename: 'welcome.pdf' },
    { query: '?template=invoice', filename: 'invoice.pdf' },
    { query: '?template=..%2Fx', filename: 'welcome.pdf' },
  ])('POST /render/file$query writes $filename', async ({ query, filename }) => {
    const res = await request(app.getHttpServer()).post(`/render/file${query}`)
    expect(res.status).toBe(201)
    expect(res.body.path).toBe(join(outputDir, filename))
    expect(existsSync(res.body.path)).toBe(true)
  })

  it('POST /render/file sends the query input to renderToFile', async () => {
    await request(app.getHttpServer()).post('/render/file?name=Ada&template=invoice').buffer(true)
    expect(sentInputs()).toEqual([
      { project: 'getting-started', template: 'invoice', data: { name: 'Ada' } },
    ])
  })

  it('answers the 404 TEMPLATE_NOT_FOUND payload for an unknown template', async () => {
    const payload = {
      code: 'TEMPLATE_NOT_FOUND',
      message: 'Template not found',
      status: 404,
      requestId: 'req_1',
    }
    reply = () => ({
      status: 404,
      headers: { 'x-request-id': payload.requestId },
      json: { code: payload.code, message: payload.message },
    })
    const res = await request(app.getHttpServer()).get('/render/pdf?template=does-not-exist')
    expect(res.status).toBe(404)
    expect(res.body).toEqual(payload)
    expect(sentInputs()).toEqual([{ ...DEFAULT_INPUT, template: 'does-not-exist' }])
  })
})

describe('GET /documents/:id/thumbnails', () => {
  /** The `thumbnails` options the SDK posted to the API. */
  function thumbnailOptions(): unknown {
    const call = recorded.find((r) => r.path.includes('thumbnails'))
    expect(call).toBeDefined()
    return (call!.body as { thumbnails?: unknown }).thumbnails
  }

  it('keeps width 480 and format png without parameters', async () => {
    await request(app.getHttpServer()).get('/documents/doc_1/thumbnails')
    expect(thumbnailOptions()).toEqual({ width: 480, format: 'png' })
  })

  it.each([
    { width: '64', format: 'jpeg' },
    { width: '1200', format: 'webp' },
    { width: '300', format: 'png' },
  ])('passes width=$width and format=$format to the SDK', async ({ width, format }) => {
    const res = await request(app.getHttpServer()).get(
      `/documents/doc_1/thumbnails?width=${width}&format=${format}`,
    )
    expect(res.status).toBe(200)
    expect(thumbnailOptions()).toEqual({ width: Number(width), format })
  })

  it.each([
    { label: 'width below 64', query: 'width=63' },
    { label: 'width above 1200', query: 'width=1201' },
    { label: 'width not a number', query: 'width=wide' },
    { label: 'width not an integer', query: 'width=100.5' },
    { label: 'unknown format', query: 'format=gif' },
    { label: 'repeated width', query: 'width=64&width=128' },
    { label: 'repeated format', query: 'format=png&format=jpeg' },
  ])('answers 400 with a JSON body for $label', async ({ query }) => {
    const res = await request(app.getHttpServer()).get(`/documents/doc_1/thumbnails?${query}`)
    expect(res.status).toBe(400)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    expect(res.body).toMatchObject({ statusCode: 400 })
    expect(recorded).toEqual([])
  })
})
