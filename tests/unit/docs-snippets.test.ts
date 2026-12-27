import { it, expect } from 'vitest'
import { existsSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { readRepoFile, ROOT } from './fixtures/repo-files'

/** The docs pages whose code comes from example-app/. */
const DOCS_PAGES = [
  'concepts/client-access',
  'concepts/configuration',
  'concepts/responses',
  'getting-started/install',
  'getting-started/quick-start',
  'production/errors',
  'production/observability',
  'production/testing',
  'reference/api',
].map((page) => `docs/src/content/docs/${page}.mdx`)

/** GitHub cannot embed a file in README.md, so it links to them. */
const PAGES = ['README.md', ...DOCS_PAGES]

/** Fences that are not framework code: shell commands, env files and JSON answers. */
const OTHER_LANGUAGES = ['bash', 'json']

/** The example-app files a page embeds (`?raw` import) or links to. */
function referencedFiles(page: string): string[] {
  const references = readRepoFile(page).matchAll(/(?:'@example-app\/|\]\(example-app\/)([^'?#)]+)/g)
  return [...references].map((match) => join('example-app', match[1] as string))
}

it.each(PAGES)('%s has no inline framework-language fence', (page) => {
  const fences = readRepoFile(page).matchAll(/^[ \t]*```(.*)\n[\s\S]*?^[ \t]*```[ \t]*$/gm)
  const languages = [...fences].map((match) => (match[1] as string).trim())
  expect(languages.filter((language) => !OTHER_LANGUAGES.includes(language))).toEqual([])
})

it.each(PAGES)('%s takes its code from files that exist in example-app/', (page) => {
  const files = referencedFiles(page)
  expect(files.length).toBeGreaterThan(0)
  expect(files.filter((file) => !existsSync(join(ROOT, file)))).toEqual([])
})

// The pull request's CI builds the docs site, but an import that no `<Code>` shows still builds.
it.each(DOCS_PAGES)('%s shows every file it imports', (page) => {
  const source = readRepoFile(page)
  const names = [...source.matchAll(/^import (\w+) from '@example-app\//gm)].map((m) => m[1])
  expect(names.length).toBeGreaterThan(0)
  expect(names.filter((name) => !source.includes(`<Code code={${name}} `))).toEqual([])
})

it('every file of example-app/snippets/ is embedded or linked by a page', () => {
  const snippets = readdirSync(join(ROOT, 'example-app/snippets'), {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)))
  const referenced = new Set(PAGES.flatMap(referencedFiles))

  expect(snippets.length).toBeGreaterThan(0)
  expect(snippets.filter((file) => !referenced.has(file))).toEqual([])
})
