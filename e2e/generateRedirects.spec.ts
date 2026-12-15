import {expect, test} from '@playwright/test'
import {generateRedirects} from 'sanity-plugin-next-redirects'
import {client, resetDataset, seedPublished, seedRedirect} from './helpers'
import {pathResolvers} from './pathResolvers'

const bySource = (a: {source: string}, b: {source: string}) => a.source.localeCompare(b.source)

test.beforeEach(resetDataset)

test('maps permanent and temporary redirects to the Next.js format', async () => {
  await seedPublished('e2e-page', {slug: 'page'})
  await seedPublished('e2e-article', {type: 'e2eArticle', slug: 'article'})
  await seedRedirect('/old-page', 'e2e-page')
  await seedRedirect('/old-article', 'e2e-article', {redirectType: 'TEMPORARY'})

  const redirects = await generateRedirects(client, pathResolvers)
  expect(redirects.sort(bySource)).toEqual([
    {source: '/old-article', destination: '/articles/article', permanent: false},
    {source: '/old-page', destination: '/page', permanent: true},
  ])
})

test('after a second rename, every old path points to the current path', async () => {
  await seedPublished('e2e-page', {slug: 'second'})
  await seedRedirect('/first', 'e2e-page')
  expect(await generateRedirects(client, pathResolvers)).toEqual([
    {source: '/first', destination: '/second', permanent: true},
  ])

  await seedPublished('e2e-page', {slug: 'third'})
  await seedRedirect('/second', 'e2e-page')
  const redirects = await generateRedirects(client, pathResolvers)
  expect(redirects.sort(bySource)).toEqual([
    {source: '/first', destination: '/third', permanent: true},
    {source: '/second', destination: '/third', permanent: true},
  ])
})

test('skips a destination type without a resolver', async () => {
  await seedPublished('e2e-page', {slug: 'page'})
  await seedPublished('e2e-note', {type: 'e2eNote', slug: 'note'})
  await seedRedirect('/old-page', 'e2e-page')
  await seedRedirect('/old-note', 'e2e-note')

  expect(await generateRedirects(client, pathResolvers)).toEqual([
    {source: '/old-page', destination: '/page', permanent: true},
  ])
})

test('skips a redirect without a destination', async () => {
  await seedPublished('e2e-page', {slug: 'page'})
  await seedRedirect('/old-page', 'e2e-page')
  // what a client that reads drafts gets for a half-filled redirect
  await client.create({_type: 'redirect', url: '/unfinished', redirectType: 'PERMANENT'})

  expect(await generateRedirects(client, pathResolvers)).toEqual([
    {source: '/old-page', destination: '/page', permanent: true},
  ])
})

test('a custom query supplies extra fields to a resolver', async () => {
  await seedPublished('e2e-page', {slug: 'page', section: 'news'})
  await seedRedirect('/old-page', 'e2e-page')

  const redirects = await generateRedirects(
    client,
    {e2ePage: (doc) => `/${doc.section}/${doc.slug.current}`},
    `*[_type == 'redirect']{..., destination->{_type, slug, section}}`,
  )
  expect(redirects).toEqual([{source: '/old-page', destination: '/news/page', permanent: true}])
})
