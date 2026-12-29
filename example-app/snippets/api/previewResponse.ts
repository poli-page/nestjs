export declare function previewResponse(
  html: string,
  options?: PreviewResponseOptions,
): PreviewResponse

export interface PreviewResponseOptions {
  cacheControl?: string
}

export interface PreviewResponse {
  html: string
  contentType: 'text/html; charset=utf-8'
  cacheControl: string
}
