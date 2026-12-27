import { Controller, Get } from '@nestjs/common'
import { PoliPageService } from '@poli-page/nestjs'

@Controller('me')
export class AuthController {
  constructor(private readonly poliPage: PoliPageService) {}

  @Get()
  async whoami(): Promise<unknown> {
    // The documented identity only: the SDK hands over the API's answer as it is.
    const { auth, key, org } = await this.poliPage.auth.whoami()
    return { auth, key, org }
  }
}
