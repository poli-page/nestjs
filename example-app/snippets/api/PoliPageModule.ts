import type { DynamicModule } from '@nestjs/common'
import type { PoliPageModuleAsyncOptions, PoliPageModuleOptions } from '@poli-page/nestjs'

export declare class PoliPageModule {
  static forRoot(options: PoliPageModuleOptions): DynamicModule
  static forRootAsync(asyncOptions: PoliPageModuleAsyncOptions): DynamicModule
}
