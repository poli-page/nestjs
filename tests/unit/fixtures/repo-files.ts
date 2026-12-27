import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const ROOT = resolve(__dirname, '../../..')

/** A file of the repository, by its path from the root. */
export const readRepoFile = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')
