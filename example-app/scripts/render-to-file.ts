import { resolve } from 'node:path'
import { PoliPage } from '@poli-page/sdk'
import { renderToFile } from '@poli-page/sdk/node'

const apiKey = process.env.POLI_PAGE_API_KEY
if (apiKey === undefined) {
  console.error('POLI_PAGE_API_KEY env var is required.')
  process.exit(1)
}

async function main(): Promise<void> {
  const baseUrl = process.env.POLI_PAGE_BASE_URL
  const client = baseUrl !== undefined
    ? new PoliPage({ apiKey: apiKey!, baseUrl })
    : new PoliPage({ apiKey: apiKey! })

  // example-app/output/ is gitignored; tsx runs this file from example-app/scripts.
  const path = resolve(__dirname, '../output/welcome.pdf')
  // Why: with moduleResolution=NodeNext, `@poli-page/sdk/node` resolves to the import-mode
  // declaration and `@poli-page/sdk` to the require-mode one. Both classes are
  // runtime-identical; the cast bridges the declaration mismatch.
  await renderToFile(
    client as unknown as Parameters<typeof renderToFile>[0],
    {
      project: 'getting-started',
      template: 'welcome',
      data: { name: 'renderToFile demo' },
    },
    path,
  )
  console.log(`Wrote ${path}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
