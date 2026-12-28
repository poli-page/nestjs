import { BadRequestException } from '@nestjs/common'

export const DEFAULT_PROJECT = 'getting-started'
export const DEFAULT_TEMPLATE = 'welcome'
export const DEFAULT_NAME = 'SDK Demo'

export const THUMBNAIL_FORMATS = ['png', 'jpeg', 'webp'] as const
export type ThumbnailFormat = (typeof THUMBNAIL_FORMATS)[number]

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

/** The 400 of a thumbnail option the app refuses, in the shape of a `PoliPageError` payload. */
function invalidOption(message: string): BadRequestException {
  return new BadRequestException({
    code: 'VALIDATION_ERROR',
    message,
    status: 400,
    requestId: null,
  })
}

/**
 * The thumbnail options: `?width=<integer>&format=png|jpeg|webp`. Only those given are sent;
 * the API checks the width's range.
 */
export function thumbnailOptions(query: Record<string, unknown>): {
  width?: number
  format?: ThumbnailFormat
} {
  const width = single(query, 'width')
  if (width !== undefined && !(/^-?\d+$/.test(width) && Number.isSafeInteger(Number(width)))) {
    throw invalidOption('Query parameter "width" must be an integer')
  }
  const format = single(query, 'format')
  if (format !== undefined && !(THUMBNAIL_FORMATS as readonly string[]).includes(format)) {
    throw invalidOption(`Query parameter "format" must be one of ${THUMBNAIL_FORMATS.join(', ')}`)
  }
  return {
    ...(width !== undefined && { width: Number(width) }),
    ...(format !== undefined && { format: format as ThumbnailFormat }),
  }
}
