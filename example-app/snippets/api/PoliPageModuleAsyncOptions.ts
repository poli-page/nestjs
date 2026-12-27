import type { ModuleMetadata, Type } from '@nestjs/common'
import type { PoliPageModuleOptions, PoliPageOptionsFactory } from '@poli-page/nestjs'

export interface PoliPageModuleAsyncOptions extends Pick<ModuleMetadata, 'imports'> {
  useFactory?: (...args: any[]) => Promise<PoliPageModuleOptions> | PoliPageModuleOptions
  useClass?: Type<PoliPageOptionsFactory>
  useExisting?: Type<PoliPageOptionsFactory>
  inject?: Array<Type<any> | string | symbol>
  registerGlobalExceptionFilter?: boolean
}
