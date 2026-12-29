import type { PoliPage } from '@poli-page/nestjs'
import type { AuthNamespace, DocumentsNamespace, RenderNamespace } from '@poli-page/sdk'

// An `@Injectable()` provider.
export declare class PoliPageService {
  constructor(client: PoliPage)
  readonly client: PoliPage
  get render(): RenderNamespace
  get documents(): DocumentsNamespace
  get auth(): AuthNamespace
}
