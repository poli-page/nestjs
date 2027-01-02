/**
 * Conformance with the Poli Page API contract (https://github.com/poli-page/api-contract).
 *
 * CI copies the pinned `contract.json` with the `poli-page/api-contract` action and sets
 * `POLI_CONTRACT` to its path. Every `kind: 'impl'` case runs against the example app
 * (`example-app/src/app.module.ts`, with `@poli-page/nestjs` mapped to this repo's `src/`):
 * a local HTTP server answers the case's `responses` in order and records each request, the
 * example app's SDK points at it through `POLI_PAGE_BASE_URL` (the module's `baseUrl` option),
 * the case's `request` goes through Nest's test client (`@nestjs/testing` + supertest), and the
 * app's answer and the recorded requests are compared with the case's `expect`. `sdk` cases are
 * the SDK's own and are ignored here. The SDK's retry settings are the defaults.
 *
 * Every impl case must pass: the last test compares the ids that passed with the contract's
 * `impl` cases, so a case that was skipped or left out fails the run.
 *
 * The contract's own `check-consumer.py`, fetched from the commit `api-contract.pin` names, checks
 * the repository (it needs network access, `curl` and `python3`): the example app's demo manifest
 * lists the contract's demo routes, no more and no fewer, with their `group` and `fields`; the
 * demo kit is the one the pinned commit publishes; README.md and the docs site document every
 * demo route; a pin moved since the last release is announced in the CHANGELOG; the pin's
 * label is a tag of the contract on the pinned commit; and the SDK commit `sdk.pin` names pins the
 * same contract commit.
 *
 * Locally: `POLI_CONTRACT=/path/to/contract.json npm test`. A missing contract is an error.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { INestApplication, Type } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { ROOT } from '../unit/fixtures/repo-files'

// ---------------------------------------------------------------------------
// Contract format 6 (README of poli-page/api-contract)
// ---------------------------------------------------------------------------

const KNOWN_FORMAT_VERSION = 6

/** The example app's key: a well-formed sandbox key, `pp_sandbox_` + 32 hex. */
const TEST_API_KEY = 'pp_sandbox_0123456789abcdef0123456789abcdef'

/** The slowest cases retry twice with the SDK's default backoff (at most 2.25 s in all). */
const CASE_TIMEOUT_MS = 30_000

const EXAMPLE_APP_MODULE = resolve(ROOT, 'example-app/src/app.module')
const DEMO_MANIFEST = resolve(ROOT, 'example-app/public/demo-manifest.json')
const CONTRACT_PIN = resolve(ROOT, 'api-contract.pin')

interface MockResponse {
  status: number
  headers?: Readonly<Record<string, string>>
  json?: unknown
  text?: string
  base64?: string
}

interface MockFault {
  fault: 'drop' | 'hang'
}

type MockStep = MockResponse | MockFault

interface ExpectedRequest {
  method: string
  path: string
  auth: 'bearer' | 'none'
  idempotencyKey: 'stable' | 'absent'
  json?: unknown
}

interface ImplExpect {
  status: number
  location?: string
  contentType?: string
  /** The body is at most one of `json`, `text` or `base64`; with none, it is not compared. */
  json?: unknown
  text?: string
  base64?: string
  requests?: readonly ExpectedRequest[]
}

interface ImplCase {
  kind: 'impl'
  id: string
  title: string
  request: { method: string; path: string }
  responses: readonly MockStep[]
  expect: ImplExpect
}

interface ContractCase {
  kind: string
  id: string
}

interface Contract {
  formatVersion: number
  /** The demo route of each SDK method, which `check-consumer.py` reads. */
  implDemo: Readonly<Record<string, { method: string; path: string }>>
  cases: readonly ContractCase[]
}

/** The `expect` fields this file compares; any other field fails the case. */
const KNOWN_EXPECT_FIELDS = new Set([
  'status',
  'location',
  'contentType',
  'json',
  'text',
  'base64',
  'requests',
])

function isImplCase(c: ContractCase): c is ImplCase {
  return c.kind === 'impl'
}

function loadContract(path: string): Contract {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (typeof parsed !== 'object' || parsed === null || !('formatVersion' in parsed)) {
    throw new Error(`${path} is not a contract.json: it has no formatVersion`)
  }
  if (parsed.formatVersion !== KNOWN_FORMAT_VERSION) {
    throw new Error(
      `contract.json formatVersion ${String(parsed.formatVersion)} is not supported ` +
        `(this test reads format ${KNOWN_FORMAT_VERSION}): update tests/contract/contract.test.ts`,
    )
  }
  if (!('cases' in parsed) || !Array.isArray(parsed.cases)) {
    throw new Error(`${path} has no cases array`)
  }
  return parsed as Contract
}

// ---------------------------------------------------------------------------
// Placeholders: {{mock}}, {{httpDate+N}}
// ---------------------------------------------------------------------------

function substitute(value: unknown, mock: string): unknown {
  if (typeof value === 'string') {
    return value.replace(/\{\{([^}]*)\}\}/g, (_match, name: string) => {
      if (name === 'mock') return mock
      const date = /^httpDate\+(\d+)$/.exec(name)
      if (date) {
        // An HTTP-date has whole seconds: round to the nearest one.
        const at = Date.now() + Number(date[1]) * 1000
        return new Date(Math.round(at / 1000) * 1000).toUTCString()
      }
      throw new Error(`Unknown contract placeholder {{${name}}}`)
    })
  }
  if (Array.isArray(value)) return value.map((item) => substitute(item, mock))
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, substitute(item, mock)]),
    )
  }
  return value
}

// ---------------------------------------------------------------------------
// Mock Poli Page API
// ---------------------------------------------------------------------------

interface RecordedRequest {
  method: string
  path: string
  headers: IncomingMessage['headers']
  body: string
}

interface MockServer {
  origin: string
  requests: RecordedRequest[]
  close(): Promise<void>
}

function answer(res: ServerResponse, step: MockResponse, origin: string): void {
  const headers = substitute(step.headers ?? {}, origin) as Record<string, string>
  const hasHeader = (name: string): boolean =>
    Object.keys(headers).some((key) => key.toLowerCase() === name)
  let body: string | Buffer | undefined
  if (step.json !== undefined) {
    body = JSON.stringify(substitute(step.json, origin))
    if (!hasHeader('content-type')) headers['content-type'] = 'application/json'
  } else if (step.text !== undefined) {
    body = step.text
  } else if (step.base64 !== undefined) {
    body = Buffer.from(step.base64, 'base64')
  }
  res.writeHead(step.status, headers)
  res.end(body)
}

async function startMockServer(steps: readonly MockStep[]): Promise<MockServer> {
  const requests: RecordedRequest[] = []
  let origin = ''
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      requests.push({
        method: req.method ?? '',
        path: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      })
      const step = steps[requests.length - 1]
      if (step === undefined) {
        // More requests than the case has answers: make it visible in the diff.
        answer(res, { status: 599, json: { error: 'MOCK_EXHAUSTED' } }, origin)
      } else if ('fault' in step) {
        if (step.fault === 'drop') req.socket.destroy()
        // 'hang': never answer.
      } else {
        answer(res, step, origin)
      }
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  origin = `http://127.0.0.1:${port}`
  return {
    origin,
    requests,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}

// ---------------------------------------------------------------------------
// Running and comparing one case
// ---------------------------------------------------------------------------

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function header(req: RecordedRequest, name: string): string | undefined {
  const value = req.headers[name]
  return Array.isArray(value) ? value.join(', ') : value
}

/**
 * The recorded requests in the shape of `expect.requests`. A field that breaks the expectation
 * keeps the observed value, so the diff shows it. `stable` means the same lowercase UUID v4 on
 * every attempt of the one SDK call a case makes. `json`, compared only when the expected request
 * has it, is the parsed body the SDK sent.
 */
function describeRequests(
  recorded: readonly RecordedRequest[],
  expected: readonly ExpectedRequest[],
): unknown[] {
  let firstKey: string | undefined
  return recorded.map((req, i) => {
    const authorization = header(req, 'authorization')
    const auth =
      authorization === undefined
        ? 'none'
        : authorization === `Bearer ${TEST_API_KEY}`
          ? 'bearer'
          : `unexpected Authorization: ${authorization}`
    const key = header(req, 'idempotency-key')
    let idempotencyKey: string
    if (key === undefined) {
      idempotencyKey = 'absent'
    } else if (!UUID_V4.test(key)) {
      idempotencyKey = `not a lowercase UUID v4: ${key}`
    } else {
      firstKey ??= key
      idempotencyKey = key === firstKey ? 'stable' : `changed: ${firstKey} then ${key}`
    }
    const out: Record<string, unknown> = { method: req.method, path: req.path, auth, idempotencyKey }
    if (expected[i] !== undefined && 'json' in expected[i]) {
      try {
        out.json = JSON.parse(req.body) as unknown
      } catch {
        out.json = `body is not JSON: ${req.body}`
      }
    }
    return out
  })
}

/** The media type of a Content-Type header, without parameters such as charset. */
function mediaType(contentType: string | undefined): string | undefined {
  return contentType?.split(';')[0]?.trim().toLowerCase()
}

async function loadExampleAppModule(): Promise<Type<unknown>> {
  const loaded: unknown = await import(EXAMPLE_APP_MODULE)
  if (
    typeof loaded !== 'object' ||
    loaded === null ||
    !('AppModule' in loaded) ||
    typeof loaded.AppModule !== 'function'
  ) {
    throw new Error(`${EXAMPLE_APP_MODULE} does not export AppModule`)
  }
  return loaded.AppModule as Type<unknown>
}

/** Sets the example app's environment for one case, and gives back a function that restores it. */
function exampleAppEnv(baseUrl: string): () => void {
  const saved = {
    POLI_PAGE_API_KEY: process.env.POLI_PAGE_API_KEY,
    POLI_PAGE_BASE_URL: process.env.POLI_PAGE_BASE_URL,
  }
  process.env.POLI_PAGE_API_KEY = TEST_API_KEY
  process.env.POLI_PAGE_BASE_URL = baseUrl
  return () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
}

async function runCase(c: ImplCase): Promise<void> {
  const unknownFields = Object.keys(c.expect).filter((field) => !KNOWN_EXPECT_FIELDS.has(field))
  expect(unknownFields).toEqual([])

  const server = await startMockServer(c.responses)
  const restoreEnv = exampleAppEnv(server.origin)
  let app: INestApplication | undefined
  try {
    const moduleRef = await Test.createTestingModule({
      imports: [await loadExampleAppModule()],
    }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    await app.init()

    const req = substitute(c.request, server.origin) as ImplCase['request']
    const res = await request(app.getHttpServer())
      [methodOf(req.method)](req.path)
      .buffer(true)
      .parse(collectBytes)

    const want = substitute(c.expect, server.origin) as ImplExpect
    expect(res.status).toBe(want.status)
    if (want.location !== undefined) {
      expect(res.headers.location).toBe(want.location)
    }
    if (want.contentType !== undefined) {
      expect(mediaType(res.headers['content-type'])).toBe(mediaType(want.contentType))
    }
    if (want.json !== undefined) {
      // Deep equality with the exact key set: the body is parsed here, not by supertest.
      expect(JSON.parse(String(res.body)) as unknown).toStrictEqual(want.json)
    }
    if (want.text !== undefined) {
      expect(String(res.body)).toBe(want.text)
    }
    if (want.base64 !== undefined) {
      expect((res.body as Buffer).toString('base64')).toBe(want.base64)
    }
    if (want.requests !== undefined) {
      expect(describeRequests(server.requests, want.requests)).toEqual(want.requests)
    }
  } finally {
    await app?.close()
    restoreEnv()
    await server.close()
  }
}

/** A supertest parser that keeps the body's bytes, whatever its content type. */
function collectBytes(res: request.Response, done: (err: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = []
  res.on('data', (chunk: Buffer) => chunks.push(chunk))
  res.on('end', () => done(null, Buffer.concat(chunks)))
}

type TestMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head'

function methodOf(method: string): TestMethod {
  const lower = method.toLowerCase()
  if (['get', 'post', 'put', 'patch', 'delete', 'head'].includes(lower)) return lower as TestMethod
  throw new Error(`Unsupported request method in the contract: ${method}`)
}

// ---------------------------------------------------------------------------
// check-consumer.py
// ---------------------------------------------------------------------------

function git(cwd: string, ...args: string[]): string {
  // A git hook can export these, and they win over `cwd`.
  const env = {
    ...process.env,
    GIT_DIR: undefined,
    GIT_WORK_TREE: undefined,
    GIT_INDEX_FILE: undefined,
  }
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', timeout: CASE_TIMEOUT_MS }).trim()
}

/**
 * `check-consumer.py docs` reads the release tags, and refuses a shallow clone. CI checks out one
 * commit without them, so fetch the history behind the clone's boundary commits, which the remote
 * has even when HEAD is not pushed, and the tags. `--force`: the checkout of a tag writes it as a
 * lightweight one, and the fetch would refuse to replace it with the annotated one.
 */
function fetchReleaseHistory(root: string): void {
  if (git(root, 'rev-parse', '--is-shallow-repository') !== 'true') return
  const shallow = resolve(root, git(root, 'rev-parse', '--git-path', 'shallow'))
  const boundary = readFileSync(shallow, 'utf8').trim().split('\n')
  git(root, 'fetch', '--quiet', '--unshallow', '--tags', '--force', 'origin', ...boundary)
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

const contractPath = process.env.POLI_CONTRACT
if (!contractPath) {
  throw new Error(
    'POLI_CONTRACT is not set: give it the path of the contract.json pinned in api-contract.pin',
  )
}

const contract = loadContract(contractPath)
const implCases = contract.cases.filter(isImplCase)
const passed: string[] = []

describe('fetchReleaseHistory', () => {
  const IDENTITY = ['-c', 'user.name=test', '-c', 'user.email=test@example.com']
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'release-history-'))
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  })

  function commit(repo: string, message: string): void {
    const unsigned = ['-c', 'commit.gpgsign=false']
    git(repo, ...IDENTITY, ...unsigned, 'commit', '--quiet', '--allow-empty', '-m', message)
  }

  it.each([
    { name: 'at a commit of the remote', localCommits: [], hookVariables: [] },
    {
      name: 'with a commit the remote does not have',
      localCommits: ['not pushed'],
      hookVariables: [],
    },
    {
      name: 'when a git hook exports its variables',
      localCommits: [],
      hookVariables: ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'],
    },
  ])('completes a shallow clone $name', ({ localCommits, hookVariables }) => {
    for (const name of hookVariables) vi.stubEnv(name, join(dir, 'hook', name))
    const origin = join(dir, 'origin')
    const clone = join(dir, 'clone')
    git(dir, 'init', '--quiet', origin)
    commit(origin, 'released')
    const unsigned = ['-c', 'tag.gpgsign=false']
    git(origin, ...IDENTITY, ...unsigned, 'tag', '-a', '-m', 'v1.0.0', 'v1.0.0')
    commit(origin, 'unreleased')
    git(dir, 'clone', '--quiet', '--depth', '1', pathToFileURL(origin).href, clone)
    for (const message of localCommits) commit(clone, message)

    fetchReleaseHistory(clone)

    expect(git(clone, 'rev-parse', '--is-shallow-repository')).toBe('false')
    expect(git(clone, 'describe', '--abbrev=0')).toBe('v1.0.0')
  })
})

describe('check-consumer.py', () => {
  let dir: string
  let script: string

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'check-consumer-'))
    script = join(dir, 'check-consumer.py')
    const [commit] = readFileSync(CONTRACT_PIN, 'utf8').split(' ')
    const url = `https://raw.githubusercontent.com/poli-page/api-contract/${commit}/check-consumer.py`
    // Retried like the workflows' download of contract.json.
    const got = spawnSync('curl', ['-fsSL', '--retry', '12', '--retry-delay', '5', '--retry-max-time', '90', '-o', script, url], {
      encoding: 'utf8',
    })
    if (got.status !== 0) throw new Error(`${url}: ${got.error?.message ?? got.stderr}`)
    fetchReleaseHistory(ROOT)
  }, 120_000)

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  function checkConsumer(args: string[], contractFile = contractPath) {
    const run = spawnSync('python3', ['-I', script, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, POLI_CONTRACT: contractFile },
    })
    if (run.error) throw run.error
    return { status: run.status, output: run.stdout + run.stderr }
  }

  it.each([
    { name: 'lists the demo routes of the contract', added: [], status: 0, problem: undefined },
    {
      name: 'fails on an extra demo route',
      added: [{ call: 'render.pdf', method: 'GET', route: '/extra' }],
      status: 1,
      problem: 'not in the contract: render.pdf GET /extra',
    },
  ])('demo manifest: $name', ({ added, status, problem }) => {
    const manifest = JSON.parse(readFileSync(DEMO_MANIFEST, 'utf8')) as { calls: unknown[] }
    const file = join(dir, 'demo-manifest.json')
    writeFileSync(file, JSON.stringify({ ...manifest, calls: [...manifest.calls, ...added] }))

    expect(checkConsumer(['manifest', file])).toEqual({
      status,
      output: problem === undefined ? '' : `${file}: ${problem}\n`,
    })
    // It fetches the pinned demo kit from the mirror.
  }, 120_000)

  it('docs: documents every demo route, and a moved pin', () => {
    expect(checkConsumer(['docs'])).toEqual({ status: 0, output: '' })
  })

  it('docs: fails on an undocumented demo route', () => {
    const file = join(dir, 'contract.json')
    const added = { 'left.behind': { method: 'GET', path: '/left/behind' } }
    writeFileSync(file, JSON.stringify({ ...contract, implDemo: { ...contract.implDemo, ...added } }))
    const [commit] = readFileSync(CONTRACT_PIN, 'utf8').split(' ')

    // The extended copy is itself refused: `docs` wants the pinned contract.
    expect(checkConsumer(['docs'], file)).toEqual({
      status: 1,
      output:
        'README.md: GET /left/behind is not documented\n' +
        'docs/src/content/docs: GET /left/behind is not documented\n' +
        `${file} is not the contract.json of poli-page/api-contract at ${commit}\n`,
    })
  })

  it('pins: the SDK commit sdk.pin names tests the contract api-contract.pin names', () => {
    expect(checkConsumer(['pins', '--sdk', 'poli-page/sdk-node'])).toEqual({ status: 0, output: '' })
  }, 120_000)
})

describe('API contract', () => {
  it('has impl cases, and no case of a kind this test does not know', () => {
    expect(implCases.length).toBeGreaterThan(0)
    const unknownKinds = contract.cases
      .map((c) => c.kind)
      .filter((kind) => kind !== 'sdk' && kind !== 'impl')
    expect(unknownKinds).toEqual([])
  })

  for (const c of implCases) {
    it(
      c.id,
      async () => {
        await runCase(c)
        passed.push(c.id)
      },
      CASE_TIMEOUT_MS,
    )
  }

  // Stays last: it reads what the case tests above recorded.
  it('passed every impl case of the contract', () => {
    expect([...passed].sort(), 'ids of the cases that passed').toEqual(
      implCases.map((c) => c.id).sort(),
    )
  })
})
