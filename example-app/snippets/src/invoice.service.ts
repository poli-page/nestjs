import { Injectable } from '@nestjs/common'
import { PoliPageService } from '@poli-page/nestjs'

@Injectable()
export class InvoiceService {
  constructor(private readonly poliPage: PoliPageService) {}

  render(invoiceNumber: string): Promise<Uint8Array> {
    return this.poliPage.render.pdf({
      project: 'billing',
      template: 'invoice',
      data: { invoiceNumber },
    })
  }
}
