import { Controller, Get, HttpException, Param, UnauthorizedException } from '@nestjs/common'
import { PoliPageService, PoliPagePdfFile } from '@poli-page/nestjs'
import { PoliPageError } from '@poli-page/sdk'

@Controller('invoices')
export class InvoiceController {
  constructor(private readonly poliPage: PoliPageService) {}

  @Get(':id')
  async pdf(@Param('id') id: string): Promise<PoliPagePdfFile> {
    try {
      const bytes = await this.poliPage.render.pdf({
        project: 'billing',
        template: 'invoice',
        data: { invoiceNumber: id },
      })
      return new PoliPagePdfFile(bytes, { filename: `invoice-${id}.pdf` })
    } catch (err) {
      if (err instanceof PoliPageError) {
        if (err.isAuthError()) throw new UnauthorizedException()
        if (err.isRateLimitError()) throw new HttpException('Slow down', 429)
        if (err.isNetworkError()) throw new HttpException('Upstream unreachable', 503)
      }
      throw err
    }
  }
}
