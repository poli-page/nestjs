import { Logger, Module } from '@nestjs/common'
import { PoliPageModule } from '@poli-page/nestjs'

const logger = new Logger('PoliPage')

@Module({
  imports: [
    PoliPageModule.forRoot({
      apiKey: process.env.POLI_PAGE_API_KEY!,
      onRequest: (event) => logger.debug(`${event.method} ${event.url} attempt=${event.attempt}`),
      onResponse: (event) => logger.log(`${event.status} in ${event.durationMs}ms requestId=${event.requestId ?? '-'}`),
      onRetry: (event) => logger.warn(`retry in ${event.delayMs}ms: ${event.reason.code}`),
      onError: (err) => logger.error(`${err.code} requestId=${err.requestId ?? '-'}: ${err.message}`),
    }),
  ],
})
export class AppModule {}
