import { BadRequestException } from '@nestjs/common'

export const DEFAULT_PROJECT = 'getting-started'
export const DEFAULT_TEMPLATE = 'welcome'
export const DEFAULT_NAME = 'SDK Demo'

export const THUMBNAIL_FORMATS = ['png', 'jpeg', 'webp'] as const
export type ThumbnailFormat = (typeof THUMBNAIL_FORMATS)[number]

export const THUMBNAIL_MIN_WIDTH = 64
export const THUMBNAIL_MAX_WIDTH = 1200

export interface DemoRenderInput {
  project: string
  template: string
  data: { name: string }
}

/** One query value as a string; absent or empty gives the fallback, a repeated one is a 400. */
function single(query: Record<string, unknown>, key: string): string | undefined {
  const value = query[key]
  if (value === undefined || value === '') return undefined
  if (typeof value !== 'string') {
    throw new BadRequestException(`Query parameter "${key}" must be given once, as text`)
  }
  return value
}

/** The SDK input of the demo routes: `?project=&template=&name=`, each with its default. */
export function demoRenderInput(query: Record<string, unknown>): DemoRenderInput {
  return {
    project: single(query, 'project') ?? DEFAULT_PROJECT,
    template: single(query, 'template') ?? DEFAULT_TEMPLATE,
    data: { name: single(query, 'name') ?? DEFAULT_NAME },
  }
}

/** The PDF's file name: `<template>.pdf` when the template name is filename-safe, else `welcome.pdf`. */
export function demoPdfFilename(input: DemoRenderInput): string {
  return /^[\w-]+$/.test(input.template) ? `${input.template}.pdf` : `${DEFAULT_TEMPLATE}.pdf`
}

/** The thumbnail options: `?width=64..1200&format=png|jpeg|webp`, defaulting to 480 and png. */
export function thumbnailOptions(query: Record<string, unknown>): {
  width: number
  format: ThumbnailFormat
} {
  const rawWidth = single(query, 'width')
  let width = 480
  if (rawWidth !== undefined) {
    width = Number(rawWidth)
    if (!/^\d+$/.test(rawWidth) || width < THUMBNAIL_MIN_WIDTH || width > THUMBNAIL_MAX_WIDTH) {
      throw new BadRequestException(
        `Query parameter "width" must be a whole number from ${THUMBNAIL_MIN_WIDTH} to ${THUMBNAIL_MAX_WIDTH}`,
      )
    }
  }
  const rawFormat = single(query, 'format') ?? 'png'
  if (!(THUMBNAIL_FORMATS as readonly string[]).includes(rawFormat)) {
    throw new BadRequestException(
      `Query parameter "format" must be one of ${THUMBNAIL_FORMATS.join(', ')}`,
    )
  }
  return { width, format: rawFormat as ThumbnailFormat }
}
