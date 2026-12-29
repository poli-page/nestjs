import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common'
import type { HttpAdapterHost } from '@nestjs/core'
import type { PoliPageError } from '@poli-page/nestjs'
import type { Observable } from 'rxjs'

// Decorated with `@Catch(PoliPageError)`.
export declare class PoliPageExceptionFilter implements ExceptionFilter {
  constructor(adapterHost?: HttpAdapterHost)
  catch(err: PoliPageError, host: ArgumentsHost): Observable<never> | undefined
}
