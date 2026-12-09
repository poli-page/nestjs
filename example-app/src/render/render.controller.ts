import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { Controller, Get, Header, Post } from '@nestjs/common'
import { PoliPageService, PoliPagePdfFile } from '@poli-page/nestjs'
import { renderToFile } from '@poli-page/sdk/node'

@Controller('render')
export class RenderController {
  constructor(private readonly poliPage: PoliPageService) {}

  @Get('pdf')
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async pdf(): Promise<PoliPagePdfFile> {
    const bytes = await this.poliPage.render.pdf({
      project: 'getting-started',
      template: 'welcome',
      data: { name: 'World' },
    })
    return new PoliPagePdfFile(bytes, { filename: 'welcome.pdf', inline: true })
  }

  @Get('stream')
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async stream(): Promise<PoliPagePdfFile> {
    const stream = await this.poliPage.render.pdfStream({
      project: 'getting-started',
      template: 'welcome',
      data: { name: 'World' },
    })
    return new PoliPagePdfFile(stream, { filename: 'welcome.pdf', inline: true })
  }

  @Post('file')
  async file(): Promise<{ path: string; sizeBytes: number }> {
    // Why: compiled to dist/src/render/render.controller.js — climb three levels
    // (render → src → dist) to land in example-app, whose output/ is gitignored.
    const output = resolve(__dirname, '../../../output/welcome.pdf')
    // Why: the SDK ships dual builds (CJS + ESM). With moduleResolution=NodeNext,
    // `@poli-page/sdk/node` resolves to the import-mode declaration while
    // `@poli-page/nestjs` (and its `PoliPage` type) resolves through the
    // require-mode one. Both classes are runtime-identical; the cast bridges
    // the declaration mismatch without touching the SDK.
    await renderToFile(
      this.poliPage.client as unknown as Parameters<typeof renderToFile>[0],
      {
        project: 'getting-started',
        template: 'welcome',
        data: { name: 'renderToFile demo' },
      },
      output,
    )
    return { path: output, sizeBytes: statSync(output).size }
  }
}
