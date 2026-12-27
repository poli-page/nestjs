import { Injectable } from '@nestjs/common'
import { InjectPoliPage, type PoliPage } from '@poli-page/nestjs'

@Injectable()
export class InvoiceService {
  constructor(@InjectPoliPage() private readonly client: PoliPage) {}

  render(invoiceNumber: string): Promise<Uint8Array> {
    return this.client.render.pdf({
      project: 'billing',
      template: 'invoice',
      data: { invoiceNumber },
    })
  }
}
