import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { Controller, Get, Header, Post, Query } from '@nestjs/common'
import { PoliPageService, PoliPagePdfFile } from '@poli-page/nestjs'
import { renderToFile } from '@poli-page/sdk/node'
import { demoRenderInput } from '../demo/demo-input'

@Controller('render')
export class RenderController {
  constructor(private readonly poliPage: PoliPageService) {}

  @Get('pdf')
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async pdf(@Query() query: Record<string, unknown>): Promise<PoliPagePdfFile> {
    const bytes = await this.poliPage.render.pdf(demoRenderInput(query))
    return new PoliPagePdfFile(bytes, { filename: 'welcome.pdf', inline: true })
  }

  @Get('stream')
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async stream(@Query() query: Record<string, unknown>): Promise<PoliPagePdfFile> {
    const stream = await this.poliPage.render.pdfStream(demoRenderInput(query))
    return new PoliPagePdfFile(stream, { filename: 'welcome.pdf', inline: true })
  }

  @Post('file')
  async file(
    @Query() query: Record<string, unknown>,
  ): Promise<{ path: string; sizeBytes: number }> {
    // Why: compiled to dist/src/render/render.controller.js — climb four levels
    // (render → src → dist → example-app) to land at the project root.
    const output = resolve(
      process.env.DEMO_OUTPUT_DIR ?? resolve(__dirname, '../../../../output'),
      'welcome.pdf',
    )
    // Why: the SDK ships dual builds (CJS + ESM). With moduleResolution=NodeNext,
    // `@poli-page/sdk/node` resolves to the import-mode declaration while
    // `@poli-page/nestjs` (and its `PoliPage` type) resolves through the
    // require-mode one. Both classes are runtime-identical; the cast bridges
    // the declaration mismatch without touching the SDK.
    await renderToFile(
      this.poliPage.client as unknown as Parameters<typeof renderToFile>[0],
      demoRenderInput(query),
      output,
    )
    return { path: output, sizeBytes: statSync(output).size }
  }
}
