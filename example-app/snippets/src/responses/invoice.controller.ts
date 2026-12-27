import { Controller, Get, Header, Param, Redirect } from '@nestjs/common'
import { PoliPagePdfFile, PoliPageService, previewResponse } from '@poli-page/nestjs'

@Controller('invoices')
export class InvoiceController {
  constructor(private readonly poliPage: PoliPageService) {}

  @Get(':id/pdf')
  @Header('Cache-Control', 'no-store, private')
  async pdf(@Param('id') id: string): Promise<PoliPagePdfFile> {
    const stream = await this.poliPage.render.pdfStream({
      project: 'billing',
      template: 'invoice',
      data: { invoiceNumber: id },
    })
    return new PoliPagePdfFile(stream, { filename: `invoice-${id}.pdf`, inline: true })
  }

  @Get('documents/:documentId/preview')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store, private')
  async preview(@Param('documentId') documentId: string): Promise<string> {
    const result = await this.poliPage.documents.preview(documentId)
    return previewResponse(result.html).html
  }

  @Get('documents/:documentId')
  @Redirect()
  async download(@Param('documentId') documentId: string): Promise<{ url: string; statusCode: number }> {
    const descriptor = await this.poliPage.documents.get(documentId)
    return { url: descriptor.presignedPdfUrl, statusCode: 302 }
  }
}
