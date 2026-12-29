import type { Readable } from 'node:stream'
import type { StreamableFile } from '@nestjs/common'

export declare class PoliPagePdfFile extends StreamableFile {
  constructor(
    body: Uint8Array | Buffer | Readable | ReadableStream<Uint8Array>,
    options?: PoliPagePdfFileOptions,
  )
  readonly cacheControl: string
}

export interface PoliPagePdfFileOptions {
  filename?: string
  inline?: boolean
  cacheControl?: string
}
