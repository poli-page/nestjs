import type { PoliPageModuleOptions } from '@poli-page/nestjs'

export interface PoliPageOptionsFactory {
  createPoliPageOptions(): Promise<PoliPageModuleOptions> | PoliPageModuleOptions
}
