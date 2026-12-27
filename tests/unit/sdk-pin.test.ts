/**
 * Between releases `@poli-page/sdk` is installed from the sdk-node commit that `sdk.pin` names.
 * A release requires a published version instead, so only a git requirement is compared.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(__dirname, '../..')
const GIT_REQUIREMENT = 'github:poli-page/sdk-node#'

describe('sdk.pin', () => {
  it.each(['package.json', 'example-app/package.json'])(
    'names the SDK commit %s installs from git',
    (manifest) => {
      const { dependencies } = JSON.parse(readFileSync(resolve(ROOT, manifest), 'utf8')) as {
        dependencies: Record<string, string>
      }
      const required = dependencies['@poli-page/sdk']
      expect(required).toBeDefined()
      if (!required?.startsWith(GIT_REQUIREMENT)) return
      const pin = readFileSync(resolve(ROOT, 'sdk.pin'), 'utf8').trim()
      expect(required.slice(GIT_REQUIREMENT.length)).toBe(pin)
    },
  )
})
