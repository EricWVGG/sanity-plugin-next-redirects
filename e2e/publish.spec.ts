import {expect, test} from '@playwright/test'
import {
  expectPublished,
  getRedirects,
  getSlug,
  openDocument,
  publishButton,
  redirectDialog,
  resetDataset,
  seedDraft,
  seedPublished,
  seedRedirect,
} from './helpers'

const ID = 'e2e-document'

const seedRename = async (from: string, to: string, type = 'e2ePage') => {
  await seedPublished(ID, {type, slug: from})
  await seedDraft(ID, {type, slug: to})
}

test.beforeEach(resetDataset)

test('first publish: no dialog, no redirect', async ({page}) => {
  await seedDraft(ID, {slug: 'first'})
  await openDocument(page, ID)
  await publishButton(page).click()

  await expectPublished(ID, 'first')
  await expect(redirectDialog(page)).toBeHidden()
  expect(await getRedirects()).toEqual([])
})

test('slug unchanged: publishes, no dialog', async ({page}) => {
  await seedPublished(ID, {slug: 'same'})
  await seedDraft(ID, {slug: 'same', title: 'New title'})
  await openDocument(page, ID)
  await publishButton(page).click()

  await expectPublished(ID, 'same')
  await expect(redirectDialog(page)).toBeHidden()
  expect(await getRedirects()).toEqual([])
})

test('slug changed, "Publish & Redirect": creates a permanent redirect', async ({page}) => {
  await seedRename('old', 'new', 'e2eArticle')
  await openDocument(page, ID, {type: 'e2eArticle'})
  await publishButton(page).click()
  await redirectDialog(page).getByRole('button', {name: 'Publish & Redirect'}).click()

  await expect(page.getByText('Redirect created').first()).toBeVisible()
  await expectPublished(ID, 'new')
  await expect(redirectDialog(page)).toBeHidden()
  expect(await getRedirects()).toMatchObject([
    {url: '/articles/old', destination: {_ref: ID}, redirectType: 'PERMANENT'},
  ])
})

test('slug changed, "Temporary" selected: creates a temporary redirect', async ({page}) => {
  await seedRename('old', 'new')
  await openDocument(page, ID)
  await publishButton(page).click()
  await redirectDialog(page).getByRole('radio', {name: 'Temporary'}).click()
  await redirectDialog(page).getByRole('button', {name: 'Publish & Redirect'}).click()

  await expectPublished(ID, 'new')
  expect(await getRedirects()).toMatchObject([
    {url: '/old', destination: {_ref: ID}, redirectType: 'TEMPORARY'},
  ])
})

test('slug changed, "just Publish": publishes, no redirect', async ({page}) => {
  await seedRename('old', 'new')
  await openDocument(page, ID)
  await publishButton(page).click()
  await redirectDialog(page).getByRole('button', {name: 'just Publish'}).click()

  await expectPublished(ID, 'new')
  expect(await getRedirects()).toEqual([])
})

test('slug changed, "Cancel": draft remains, no redirect', async ({page}) => {
  await seedRename('old', 'new')
  await openDocument(page, ID)
  await publishButton(page).click()
  await redirectDialog(page).getByRole('button', {name: 'Cancel'}).click()

  await expect(redirectDialog(page)).toBeHidden()
  // gives an unwanted publish time to show up
  await page.waitForTimeout(2000)
  expect(await getSlug(ID)).toBe('old')
  expect(await getSlug(`drafts.${ID}`)).toBe('new')
  expect(await getRedirects()).toEqual([])
})

test('slug changed back: replaces the circular redirect', async ({page}) => {
  // the document moved from /first to /second, and now moves back
  await seedRename('second', 'first')
  await seedRedirect('/first', ID)
  await openDocument(page, ID)
  await publishButton(page).click()
  await redirectDialog(page).getByRole('button', {name: 'Publish & Redirect'}).click()

  await expectPublished(ID, 'first')
  expect(await getRedirects()).toMatchObject([{url: '/second', destination: {_ref: ID}}])
})

test('suppressDialog: creates a redirect without a dialog', async ({page}) => {
  await seedRename('old', 'new')
  await openDocument(page, ID, {workspace: 'suppressed'})
  await publishButton(page).click()

  // nothing here clicks a dialog, so publishing proves there was none
  await expectPublished(ID, 'new')
  expect(await getRedirects()).toMatchObject([
    {url: '/old', destination: {_ref: ID}, redirectType: 'PERMANENT'},
  ])
})

test('type without a resolver: uses the built-in Publish action', async ({page}) => {
  await seedRename('old', 'new', 'e2eNote')
  await openDocument(page, ID, {type: 'e2eNote'})
  await publishButton(page).click()

  await expectPublished(ID, 'new')
  expect(await getRedirects()).toEqual([])
})

test('customRedirectSchema: creates a document of that type', async ({page}) => {
  await seedRename('old', 'new')
  await openDocument(page, ID, {workspace: 'custom'})
  await publishButton(page).click()
  await redirectDialog(page).getByRole('button', {name: 'Publish & Redirect'}).click()

  await expectPublished(ID, 'new')
  expect(await getRedirects('customRedirect')).toMatchObject([
    {url: '/old', destination: {_ref: ID}, redirectType: 'PERMANENT'},
  ])
  expect(await getRedirects()).toEqual([])
})

test('customRedirectSchema, slug changed back: replaces the circular redirect', async ({page}) => {
  await seedRename('second', 'first')
  await seedRedirect('/first', ID, {type: 'customRedirect'})
  await openDocument(page, ID, {workspace: 'custom'})
  await publishButton(page).click()
  await redirectDialog(page).getByRole('button', {name: 'Publish & Redirect'}).click()
  await expectPublished(ID, 'first')

  // Known quirk: the check in PublishAndCreateRedirect.tsx hardcodes `_type == 'redirect'`.
  // Called here, not at the top, so that a failure in the steps above still fails the test.
  test.fail()
  expect(await getRedirects('customRedirect')).toMatchObject([{url: '/second'}])
})
