/**
 * The example app's demo routes take `project`, `template` and `name` (and, for thumbnails,
 * `shortSide` and `format`) from the query. The real `AppModule` runs against a local HTTP server
 * that stands in for the Poli Page API and records what the SDK sends.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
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
    { label: 'GET /render/preview', method: 'get', path: '/render/preview' },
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

  it.each([
    { label: 'no parameter', query: '' },
    { label: 'empty parameters', query: '?shortSide=&format=' },
  ])('sends no option for $label', async ({ query }) => {
    const res = await request(app.getHttpServer()).get(`/documents/doc_1/thumbnails${query}`)
    expect(res.status).toBe(200)
    expect(sentInputs()).toEqual([{}])
  })

  it.each([
    { query: 'shortSide=300&format=png', sent: { shortSide: 300, format: 'png' } },
    { query: 'shortSide=300', sent: { shortSide: 300 } },
    { query: 'format=webp', sent: { format: 'webp' } },
    { query: 'shortSide=1500', sent: { shortSide: 1500 } },
    { query: 'shortSide=1&format=jpeg', sent: { shortSide: 1, format: 'jpeg' } },
    { query: 'shortSide=-5', sent: { shortSide: -5 } },
    // The deprecated option is not a parameter of the route any more.
    { query: 'width=300&format=png', sent: { format: 'png' } },
  ])('sends only the options of $query', async ({ query, sent }) => {
    const res = await request(app.getHttpServer()).get(`/documents/doc_1/thumbnails?${query}`)
    expect(res.status).toBe(200)
    expect(thumbnailOptions()).toEqual(sent)
  })

  it.each([
    { query: 'shortSide=abc', message: 'shortSide must be an integer' },
    { query: 'shortSide=100.5', message: 'shortSide must be an integer' },
    { query: 'shortSide=9007199254740993', message: 'shortSide must be an integer' },
    { query: `shortSide=${'9'.repeat(400)}`, message: 'shortSide must be an integer' },
    { query: 'format=gif', message: 'Query parameter "format" must be one of png, jpeg, webp' },
  ])('answers the VALIDATION_ERROR payload for $query', async ({ query, message }) => {
    const res = await request(app.getHttpServer()).get(`/documents/doc_1/thumbnails?${query}`)
    expect(res.status).toBe(400)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    expect(res.body).toEqual({ code: 'VALIDATION_ERROR', message, status: 400, requestId: null })
    expect(recorded).toEqual([])
  })

  it.each([
    { label: 'repeated shortSide', query: 'shortSide=64&shortSide=128' },
    { label: 'repeated format', query: 'format=png&format=jpeg' },
  ])('answers 400 with a JSON body for a $label', async ({ query }) => {
    const res = await request(app.getHttpServer()).get(`/documents/doc_1/thumbnails?${query}`)
    expect(res.status).toBe(400)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    expect(res.body).toMatchObject({ statusCode: 400 })
    expect(recorded).toEqual([])
  })
})

describe('GET /documents/:id/verify', () => {
  const SHA256 = 'a'.repeat(64)

  it('verifies the hash the document recorded', async () => {
    reply = (req) =>
      req.path === '/v1/integrity/verify'
        ? { status: 200, json: { matches: [] } }
        : { status: 200, json: { ...DESCRIPTOR, sha256: SHA256 } }
    const res = await request(app.getHttpServer()).get('/documents/doc_1/verify')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ matches: [] })
    expect(recorded.map((r) => [r.method, r.path, r.body])).toEqual([
      ['GET', '/v1/documents/doc_1', undefined],
      ['POST', '/v1/integrity/verify', { sha256: SHA256 }],
    ])
  })

  it('answers 409 without calling verify when the document recorded no hash', async () => {
    reply = () => ({ status: 200, json: { ...DESCRIPTOR, sha256: null } })
    const res = await request(app.getHttpServer()).get('/documents/doc_1/verify')
    expect(res.status).toBe(409)
    expect(res.body).toMatchObject({ statusCode: 409 })
    expect(recorded.map((r) => r.path)).toEqual(['/v1/documents/doc_1'])
  })
})

describe('the demo explorer', () => {
  const EXAMPLE_APP = resolve(__dirname, '../../example-app')
  const KIT = join(EXAMPLE_APP, 'public/poli-demo')

  interface ManifestCall {
    id: string
    group: string
    method: string
    route: string
    fields: string[]
    code: string
  }
  interface Manifest {
    framework: string
    package: string
    version: string
    docs: string
    setup?: string
    calls: ManifestCall[]
  }

  const manifest = JSON.parse(
    readFileSync(join(EXAMPLE_APP, 'public/demo-manifest.json'), 'utf8'),
  ) as Manifest

  /** The handler source each manifest call shows the code of. */
  const HANDLERS: Record<string, string> = {
    'render-pdf': 'src/render/render.controller.ts',
    'render-stream': 'src/render/render.controller.ts',
    'render-file': 'src/render/render.controller.ts',
    'render-preview': 'src/render/render.controller.ts',
    'document-store': 'src/documents/document.controller.ts',
    'document-get': 'src/documents/document.controller.ts',
    'document-preview': 'src/documents/document.controller.ts',
    'document-thumbnails': 'src/documents/document.controller.ts',
    'document-proof': 'src/documents/document.controller.ts',
    'document-verify': 'src/documents/document.controller.ts',
    'document-delete': 'src/documents/document.controller.ts',
    'auth-whoami': 'src/auth/auth.controller.ts',
    'error-not-found': 'src/errors/error.controller.ts',
  }

  const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim()

  it('answers / with the kit page', async () => {
    const res = await request(app.getHttpServer()).get('/')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/text\/html/)
    expect(res.text).toBe(readFileSync(join(KIT, 'index.html'), 'utf8'))
  })

  it('answers /demo-manifest.json with the manifest', async () => {
    const res = await request(app.getHttpServer()).get('/demo-manifest.json')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    expect(res.body).toEqual(manifest)
  })

  it.each([
    { file: 'demo.css', type: /text\/css/ },
    { file: 'demo.js', type: /javascript/ },
    { file: 'fonts/ibm-plex-sans-latin.woff2', type: /woff2/ },
  ])('serves the kit file $file under /poli-demo/', async ({ file, type }) => {
    const res = await request(app.getHttpServer()).get(`/poli-demo/${file}`).buffer(true)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(type)
  })

  // index.html is served at `/`; every other stamped file must come back over HTTP, so a
  // deeper kit layout (the routes cover two segments) fails here instead of 404ing silently.
  const stampedFiles = Object.keys(
    (JSON.parse(readFileSync(join(KIT, 'STAMP.json'), 'utf8')) as { files: Record<string, string> })
      .files,
  ).filter((file) => file !== 'index.html')

  it.each(stampedFiles)('serves the stamped kit file %s under /poli-demo/', async (file) => {
    const res = await request(app.getHttpServer()).get(`/poli-demo/${file}`).buffer(true)
    expect(res.status).toBe(200)
  })

  it.each([
    '/poli-demo/missing.js',
    '/poli-demo/%2e%2e/demo-manifest.json',
    '/poli-demo/..%2fSTAMP.json/x',
  ])('does not serve %s', async (path) => {
    const res = await request(app.getHttpServer()).get(path)
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.text).not.toContain('"framework"')
  })

  it('lists one call per route of the app', () => {
    expect(manifest.calls.map((c) => `${c.method} ${c.route}`)).toEqual([
      'GET /render/pdf',
      'GET /render/stream',
      'POST /render/file',
      'GET /render/preview',
      'POST /documents',
      'GET /documents/{id}',
      'GET /documents/{id}/preview',
      'GET /documents/{id}/thumbnails',
      'GET /documents/{id}/proof',
      'GET /documents/{id}/verify',
      'DELETE /documents/{id}',
      'GET /me',
      'GET /errors/not-found',
    ])
    expect(manifest.calls.map((c) => c.id)).toEqual(Object.keys(HANDLERS))
  })

  it.each(manifest.calls.map((call) => ({ id: call.id, code: call.code })))(
    'shows the code of $id verbatim from its handler',
    ({ id, code }) => {
      const handler = HANDLERS[id]
      if (handler === undefined) throw new Error(`no handler file listed for ${id}`)
      const source = readFileSync(join(EXAMPLE_APP, handler), 'utf8')
      expect(code.trim()).not.toBe('')
      expect(normalize(source)).toContain(normalize(code))
    },
  )

  it('puts every call in a group the kit draws', () => {
    const source = readFileSync(join(KIT, 'demo.js'), 'utf8')
    const list = /const GROUPS = \[([^\]]*)\]/.exec(source)?.[1] ?? ''
    const drawn = [...list.matchAll(/'([^']+)'/g)].map((match) => match[1])
    expect(drawn.length).toBeGreaterThan(0)
    const hidden = manifest.calls.filter((call) => !drawn.includes(call.group))
    expect(hidden.map((call) => call.id)).toEqual([])
  })

  it('has a kit input for every field of every call', () => {
    const source = readFileSync(join(KIT, 'demo.js'), 'utf8')
    const block = /const FIELDS = \{([\s\S]*?)\n\};/.exec(source)?.[1] ?? ''
    const inputs = [...block.matchAll(/^\t(\w+):/gm)].map((match) => match[1])
    expect(inputs.length).toBeGreaterThan(0)
    const missing = manifest.calls.flatMap((call) => call.fields).filter((f) => !inputs.includes(f))
    expect(missing).toEqual([])
  })

  it('shows the client setup verbatim from AppModule', () => {
    const source = readFileSync(join(EXAMPLE_APP, 'src/app.module.ts'), 'utf8')
    expect(typeof manifest.setup).toBe('string')
    expect(manifest.setup?.trim()).not.toBe('')
    expect(manifest.setup).toContain('PoliPageModule.forRootAsync(')
    expect(normalize(source)).toContain(normalize(manifest.setup ?? ''))
  })

  it('names the package at the version this repository pins', () => {
    const pkg = JSON.parse(readFileSync(resolve(EXAMPLE_APP, '../package.json'), 'utf8')) as {
      name: string
      version: string
    }
    expect(manifest.framework).toBe('NestJS')
    expect(manifest.package).toBe(pkg.name)
    expect(manifest.version).toBe(pkg.version)
    expect(manifest.docs).toBe('https://poli-page.github.io/nestjs/')
  })

  it('keeps every vendored kit file as stamped', () => {
    const stamp = JSON.parse(readFileSync(join(KIT, 'STAMP.json'), 'utf8')) as {
      files: Record<string, string>
    }
    const actual = Object.fromEntries(
      Object.keys(stamp.files).map((file) => [
        file,
        createHash('sha256').update(readFileSync(join(KIT, file))).digest('hex'),
      ]),
    )
    expect(Object.keys(actual).length).toBeGreaterThan(0)
    expect(actual).toEqual(stamp.files)
  })
})
