/**
 * Between releases `@poli-page/sdk` is installed from the sdk-node commit that `sdk.pin` names.
 * A release requires a published version instead, so only a git requirement is compared.
 */
import { describe, expect, it } from 'vitest'
import { readRepoFile } from './fixtures/repo-files'

const GIT_REQUIREMENT = 'github:poli-page/sdk-node#'

describe('sdk.pin', () => {
  it.each(['package.json', 'example-app/package.json'])(
    'names the SDK commit %s installs from git',
    (manifest) => {
      const { dependencies } = JSON.parse(readRepoFile(manifest)) as {
        dependencies: Record<string, string>
      }
      const required = dependencies['@poli-page/sdk']
      expect(required).toBeDefined()
      if (!required?.startsWith(GIT_REQUIREMENT)) return
      const pin = readRepoFile('sdk.pin').trim()
      expect(required.slice(GIT_REQUIREMENT.length)).toBe(pin)
    },
  )
})
