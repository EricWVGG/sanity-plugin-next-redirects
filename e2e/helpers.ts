import {createClient} from '@sanity/client'
import {expect, type Page} from '@playwright/test'
import {readTarget} from './target'

const {projectId, dataset, token} = readTarget()

export const client = createClient({
  projectId,
  dataset,
  token,
  apiVersion: '2025-08-25',
  useCdn: false,
})

type Workspace = 'default' | 'suppressed' | 'custom'
type RedirectDoc = {
  _id: string
  url: string
  redirectType: string
  destination: {_ref: string}
}

const REDIRECT_TYPES = ['redirect', 'customRedirect']
const DOCUMENT_TYPES = ['e2ePage', 'e2eArticle', 'e2eNote']

/** Deletes only the types these tests own. */
export const resetDataset = async () => {
  // redirects first: they hold strong references to the documents
  for (const types of [REDIRECT_TYPES, DOCUMENT_TYPES]) {
    await client.delete({query: '*[_type in $types]', params: {types}})
  }
}

type DocOptions = {type?: string; slug: string; title?: string; section?: string}

const toDocument = (_id: string, {type = 'e2ePage', slug, ...fields}: DocOptions) => ({
  _id,
  _type: type,
  title: 'Test document',
  slug: {_type: 'slug', current: slug},
  ...fields,
})

export const seedPublished = (id: string, options: DocOptions) =>
  client.createOrReplace(toDocument(id, options))

export const seedDraft = (id: string, options: DocOptions) =>
  client.createOrReplace(toDocument(`drafts.${id}`, options))

export const seedRedirect = (
  url: string,
  destinationId: string,
  {type = 'redirect', redirectType = 'PERMANENT'} = {},
) =>
  client.create({
    _type: type,
    url,
    redirectType,
    destination: {_type: 'reference', _ref: destinationId},
  })

export const getRedirects = (type = 'redirect') =>
  client.fetch<RedirectDoc[]>('*[_type == $type] | order(url asc)', {type})

export const getSlug = (id: string) =>
  client.fetch<string | null>('*[_id == $id][0].slug.current', {id}, {perspective: 'raw'})

/**
 * Waits until the draft is published. The plugin writes its redirect before it publishes,
 * so redirects can be checked without polling after this.
 */
export const expectPublished = async (id: string, slug: string) => {
  await expect
    .poll(async () => [await getSlug(id), await getSlug(`drafts.${id}`)])
    .toEqual([slug, null])
}

export const publishButton = (page: Page) => page.getByTestId('action-publish')

export const redirectDialog = (page: Page) =>
  page.getByRole('dialog').filter({hasText: 'Create a redirect?'})

/** Signs in to the Studio and opens a document by edit intent. */
export const openDocument = async (
  page: Page,
  id: string,
  {type = 'e2ePage', workspace = 'default'}: {type?: string; workspace?: Workspace} = {},
) => {
  // An unclaimed project shows a "Claim this project" toast, at any moment, on top of the dialog.
  const remindMeLater = page.getByRole('button', {name: 'Remind me later'})
  await page.addLocatorHandler(remindMeLater, () => remindMeLater.click())

  const path = `/${workspace}/intent/edit/id=${id};type=${type}`
  try {
    await page.goto(`${path}#token=${encodeURIComponent(token)}`)
  } catch {
    // Playwright's own error contains the full URL, and so the token
    throw new Error(`Could not open ${path}`)
  }
  await expect(publishButton(page)).toBeEnabled({timeout: 60_000})
}
