import type { PoliPageError, RequestEvent, ResponseEvent, RetryEvent } from '@poli-page/nestjs'

export interface PoliPageModuleOptions {
  apiKey: string
  baseUrl?: string
  timeout?: number
  maxRetries?: number
  retryDelay?: number
  onRequest?: (e: RequestEvent) => void
  onResponse?: (e: ResponseEvent) => void
  onRetry?: (e: RetryEvent) => void
  onError?: (err: PoliPageError) => void
  registerGlobalExceptionFilter?: boolean
}
