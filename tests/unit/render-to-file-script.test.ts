import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

const renderToFile = vi.hoisted(() => vi.fn())
vi.mock('@poli-page/sdk/node', () => ({ renderToFile }))

describe('example-app render-to-file script', () => {
  beforeEach(() => {
    vi.resetModules()
    renderToFile.mockReset()
    renderToFile.mockResolvedValue(undefined)
    vi.stubEnv('POLI_PAGE_API_KEY', 'test-key')
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it("calls the SDK's renderToFile with the welcome template and example-app/output/welcome.pdf", async () => {
    await import('../../example-app/scripts/render-to-file')
    await vi.waitFor(() => expect(renderToFile).toHaveBeenCalledTimes(1))

    const [client, request, path] = renderToFile.mock.calls[0]!
    expect(client).toBeDefined()
    expect(request).toEqual({
      project: 'getting-started',
      template: 'welcome',
      data: { name: 'renderToFile demo' },
    })
    expect(path).toBe(resolve(__dirname, '../../example-app/output/welcome.pdf'))
  })
})
