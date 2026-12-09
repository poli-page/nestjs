import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

const script = readFileSync(
  resolve(__dirname, '../../example-app/scripts/render-to-file.ts'),
  'utf8',
)

describe('example-app render-to-file script', () => {
  it("imports renderToFile from '@poli-page/sdk/node'", () => {
    expect(script).toMatch(
      /import\s*\{[^}]*\brenderToFile\b[^}]*\}\s*from\s*['"]@poli-page\/sdk\/node['"]/,
    )
  })

  it('calls renderToFile', () => {
    expect(script).toMatch(/\brenderToFile\(/)
  })

  it('does not write the file itself', () => {
    expect(script).not.toMatch(/writeFileSync/)
  })
})
