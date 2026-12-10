import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Controller, Get, Header, NotFoundException, Param, Res } from '@nestjs/common'

/** The part of an Express response this controller uses. */
interface FileResponse {
  sendFile(
    path: string,
    options: { root: string; dotfiles: 'deny' },
    done: (error?: Error) => void,
  ): void
}

/** `example-app/public`, found from the source (`src/demo`) or the build (`dist/src/demo`). */
function publicDir(): string {
  let dir = __dirname
  while (!existsSync(join(dir, 'public', 'poli-demo'))) {
    const parent = dirname(dir)
    if (parent === dir) throw new Error('example-app/public/poli-demo not found')
    dir = parent
  }
  return join(dir, 'public')
}

const PUBLIC_DIR = publicDir()

const KIT_DIR = join(PUBLIC_DIR, 'poli-demo')

/** Sends one file from `root`; a path that leaves it, or a missing file, is a 404. */
function send(res: FileResponse, root: string, path: string): Promise<void> {
  return new Promise((done, fail) => {
    res.sendFile(path, { root, dotfiles: 'deny' }, (error) =>
      error ? fail(new NotFoundException()) : done(),
    )
  })
}

/** The shared Poli Page demo page: the page, its manifest and its vendored kit files. */
@Controller()
export class DemoController {
  @Get('/')
  @Header('Cache-Control', 'no-store')
  async page(@Res() res: FileResponse): Promise<void> {
    await send(res, KIT_DIR, 'index.html')
  }

  @Get('demo-manifest.json')
  @Header('Cache-Control', 'no-store')
  async manifest(@Res() res: FileResponse): Promise<void> {
    await send(res, PUBLIC_DIR, 'demo-manifest.json')
  }

  // Two named routes rather than a wildcard: the wildcard syntax differs between
  // Express 4 (NestJS 10) and Express 5 (NestJS 11+), named parameters do not.
  @Get('poli-demo/:file')
  async kitFile(@Param('file') file: string, @Res() res: FileResponse): Promise<void> {
    await send(res, KIT_DIR, file)
  }

  @Get('poli-demo/:dir/:file')
  async kitSubFile(
    @Param('dir') dir: string,
    @Param('file') file: string,
    @Res() res: FileResponse,
  ): Promise<void> {
    await send(res, KIT_DIR, `${dir}/${file}`)
  }
}
