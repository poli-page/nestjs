// Types only: the build fails when a declaration of snippets/api/, which the docs site's API page
// shows, differs from the package's.
// Both lockfiles must hold the same @nestjs/core version: `HttpAdapterHost` has private members, so
// two versions of it are never the same type.
import type * as pkg from '@poli-page/nestjs'
import type * as decorator from '../snippets/api/InjectPoliPage'
import type * as filter from '../snippets/api/PoliPageExceptionFilter'
import type * as poliPageModule from '../snippets/api/PoliPageModule'
import type { PoliPageModuleAsyncOptions } from '../snippets/api/PoliPageModuleAsyncOptions'
import type { PoliPageModuleOptions } from '../snippets/api/PoliPageModuleOptions'
import type { PoliPageOptionsFactory } from '../snippets/api/PoliPageOptionsFactory'
import type * as pdfFile from '../snippets/api/PoliPagePdfFile'
import type * as service from '../snippets/api/PoliPageService'
import type * as preview from '../snippets/api/previewResponse'
import type * as tokens from '../snippets/api/tokens'

type Same<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Holds<T extends true> = T

// A declared class never has the private members of the real one: compare what is public.
// `prototype` is the instance type again, private members included.
type Members<T> = Pick<T, Exclude<keyof T, 'prototype'>>
type Class = abstract new (...args: never[]) => unknown
type SameClass<A extends Class, B extends Class> = Same<
  [Members<A>, Members<InstanceType<A>>, ConstructorParameters<A>],
  [Members<B>, Members<InstanceType<B>>, ConstructorParameters<B>]
>

export type ApiReferenceChecks = [
  Holds<SameClass<typeof poliPageModule.PoliPageModule, typeof pkg.PoliPageModule>>,
  Holds<Same<PoliPageModuleOptions, pkg.PoliPageModuleOptions>>,
  Holds<Same<PoliPageModuleAsyncOptions, pkg.PoliPageModuleAsyncOptions>>,
  Holds<Same<PoliPageOptionsFactory, pkg.PoliPageOptionsFactory>>,
  Holds<SameClass<typeof service.PoliPageService, typeof pkg.PoliPageService>>,
  Holds<Same<typeof decorator.InjectPoliPage, typeof pkg.InjectPoliPage>>,
  // Two `unique symbol` declarations are never the same type: compare the names.
  Holds<Same<keyof typeof tokens, Extract<keyof typeof pkg, `${string}_TOKEN`>>>,
  Holds<SameClass<typeof pdfFile.PoliPagePdfFile, typeof pkg.PoliPagePdfFile>>,
  Holds<Same<pdfFile.PoliPagePdfFileOptions, pkg.PoliPagePdfFileOptions>>,
  Holds<Same<typeof preview.previewResponse, typeof pkg.previewResponse>>,
  Holds<Same<preview.PreviewResponseOptions, pkg.PreviewResponseOptions>>,
  Holds<Same<preview.PreviewResponse, pkg.PreviewResponse>>,
  Holds<SameClass<typeof filter.PoliPageExceptionFilter, typeof pkg.PoliPageExceptionFilter>>,
]
