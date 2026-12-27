import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { Controller, Get, Header, Post, Query } from '@nestjs/common'
import { PoliPageService, PoliPagePdfFile, previewResponse } from '@poli-page/nestjs'
import { renderToFile } from '@poli-page/sdk/node'
import { demoPdfFilename, demoRenderInput } from '../demo/demo-input'

@Controller('render')
export class RenderController {
  constructor(private readonly poliPage: PoliPageService) {}

  @Get('pdf')
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async pdf(@Query() query: Record<string, unknown>): Promise<PoliPagePdfFile> {
    const input = demoRenderInput(query)
    const bytes = await this.poliPage.render.pdf(input)
    return new PoliPagePdfFile(bytes, { filename: demoPdfFilename(input), inline: true })
  }

  @Get('stream')
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async stream(@Query() query: Record<string, unknown>): Promise<PoliPagePdfFile> {
    const input = demoRenderInput(query)
    const stream = await this.poliPage.render.pdfStream(input)
    return new PoliPagePdfFile(stream, { filename: demoPdfFilename(input), inline: true })
  }

  @Get('preview')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async preview(@Query() query: Record<string, unknown>): Promise<string> {
    const result = await this.poliPage.render.preview(demoRenderInput(query))
    return previewResponse(result.html).html
  }

  @Post('file')
  async file(
    @Query() query: Record<string, unknown>,
  ): Promise<{ path: string; sizeBytes: number }> {
    const input = demoRenderInput(query)
    // Why: compiled to dist/src/render/render.controller.js — climb four levels
    // (render → src → dist → example-app) to land at the project root.
    const output = resolve(
      process.env.DEMO_OUTPUT_DIR ?? resolve(__dirname, '../../../../output'),
      demoPdfFilename(input),
    )
    // Why: the SDK ships dual builds (CJS + ESM). With moduleResolution=NodeNext,
    // `@poli-page/sdk/node` resolves to the import-mode declaration while
    // `@poli-page/nestjs` (and its `PoliPage` type) resolves through the
    // require-mode one. Both classes are runtime-identical; the cast bridges
    // the declaration mismatch without touching the SDK.
    await renderToFile(
      this.poliPage.client as unknown as Parameters<typeof renderToFile>[0],
      input,
      output,
    )
    return { path: output, sizeBytes: statSync(output).size }
  }
}
