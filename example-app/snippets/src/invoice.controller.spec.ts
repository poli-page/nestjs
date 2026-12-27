import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Test } from '@nestjs/testing'
import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { PoliPageError } from '@poli-page/sdk'
import { PoliPageModule, POLI_PAGE_CLIENT_TOKEN, type PoliPage } from '@poli-page/nestjs'
import { InvoiceController } from './invoice.controller'

describe('InvoiceController', () => {
  const pdf = vi.fn()
  const fakeClient = { render: { pdf }, documents: {} } as unknown as PoliPage
  let app: INestApplication

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PoliPageModule.forRoot({ apiKey: `pp_sandbox_${'0'.repeat(32)}` })],
      controllers: [InvoiceController],
    })
      .overrideProvider(POLI_PAGE_CLIENT_TOKEN)
      .useValue(fakeClient)
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
  })

  afterAll(() => app.close())

  it('answers the PDF', async () => {
    pdf.mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46]))
    const res = await request(app.getHttpServer()).get('/invoices/INV-001')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('application/pdf')
    expect(pdf).toHaveBeenCalledWith({
      project: 'billing',
      template: 'invoice',
      data: { invoiceNumber: 'INV-001' },
    })
  })

  it('answers a missing template as 404 JSON', async () => {
    pdf.mockRejectedValue(
      new PoliPageError("Template 'invoice' not found in project 'billing'.", 'TEMPLATE_NOT_FOUND', 404, 'req_123'),
    )
    const res = await request(app.getHttpServer()).get('/invoices/INV-001')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({
      code: 'TEMPLATE_NOT_FOUND',
      message: "Template 'invoice' not found in project 'billing'.",
      status: 404,
      requestId: 'req_123',
    })
  })
})
