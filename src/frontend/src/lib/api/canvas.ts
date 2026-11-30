/**
 * Canvas's design routes: create, list, open and rename (design doc 03 §3.1).
 *
 * Types are generated from Canvas's OpenAPI document (register D23):
 * `npm run generate:api` regenerates `src/types/canvas.ts`. Like `asset.ts`, each
 * call throws a `ProblemError` rather than returning `openapi-fetch`'s two-shaped
 * result.
 */

import createClient from 'openapi-fetch'

import { problemFromBody } from './client'
import { CANVAS_URL } from '../config'
import type { components, paths } from '../../types/canvas'

export type Design = components['schemas']['DocumentResponse']
export type DesignPage = components['schemas']['DocumentPage']

const client = createClient<paths>({ baseUrl: CANVAS_URL })

const auth = (accessToken: string) => ({ Authorization: `Bearer ${accessToken}` })

export async function listDesigns(
  accessToken: string,
  cursor?: string | null,
): Promise<DesignPage> {
  const { data, error, response } = await client.GET('/api/v1/documents', {
    headers: auth(accessToken),
    params: { query: cursor ? { cursor } : {} },
  })
  if (error !== undefined) throw problemFromBody(response.status, error)
  return data
}

export async function createDesign(accessToken: string): Promise<Design> {
  const { data, error, response } = await client.POST('/api/v1/documents', {
    headers: auth(accessToken),
  })
  // The document declares no error body for this route (it takes no input to
  // refuse), so `error` is typed `never`; the absence of data is the failure.
  if (data === undefined) throw problemFromBody(response.status, error)
  return data
}

export async function getDesign(accessToken: string, documentId: string): Promise<Design> {
  const { data, error, response } = await client.GET('/api/v1/documents/{document_id}', {
    headers: auth(accessToken),
    params: { path: { document_id: documentId } },
  })
  if (error !== undefined) throw problemFromBody(response.status, error)
  return data
}

export async function renameDesign(
  accessToken: string,
  documentId: string,
  name: string,
): Promise<Design> {
  const { data, error, response } = await client.PATCH('/api/v1/documents/{document_id}', {
    headers: auth(accessToken),
    params: { path: { document_id: documentId } },
    body: { name },
  })
  if (error !== undefined) throw problemFromBody(response.status, error)
  return data
}
