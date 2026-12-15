/**
 * Chooses the Sanity project for an e2e run and writes it to `.cache/target.json`.
 *
 * Runs before Playwright, which starts its web server before `globalSetup`.
 * Never print the token, the claim link, or raw CLI output: each one grants full access.
 */
import {execFile} from 'node:child_process'
import {chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {createClient} from '@sanity/client'

const E2E_DIR = dirname(fileURLToPath(import.meta.url))
const CACHE_DIR = join(E2E_DIR, '.cache')
const ENV_FILE = join(E2E_DIR, '.env.local')
const CLI_CONFIG_FILE = join(CACHE_DIR, 'sanity-config.json')
const PROJECT_FILE = join(CACHE_DIR, 'project.json')
const TARGET_FILE = join(CACHE_DIR, 'target.json')

const DEFAULT_DATASET = 'next-redirects-e2e'
const MIN_TIME_LEFT = 2 * 60 * 60 * 1000 // milliseconds

/** An error whose message is safe and useful to show as is. */
class ProvisionError extends Error {}

const writePrivateJson = (path, value) => {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, {mode: 0o600})
  // `mode` only applies to new files
  chmodSync(path, 0o600)
}

/**
 * Confirms the token can write to the dataset. The mutation is a dry run, so nothing is stored.
 * Returns the HTTP status of the failure (0 when there was no response), or null on success.
 */
const checkAccess = async ({projectId, dataset, token}) => {
  const client = createClient({
    projectId,
    dataset,
    token,
    apiVersion: '2025-08-25',
    useCdn: false,
  })
  try {
    await client.create({_type: 'e2ePage'}, {dryRun: true})
    return null
  } catch (err) {
    return err?.statusCode ?? err?.response?.statusCode ?? 0
  }
}

const useProvidedProject = async (projectId) => {
  const dataset = process.env.SANITY_E2E_DATASET?.trim() || DEFAULT_DATASET
  const token = process.env.SANITY_E2E_TOKEN?.trim()

  if (dataset.toLowerCase() === 'production') {
    throw new ProvisionError(
      'SANITY_E2E_DATASET is "production". These tests delete documents, so they refuse to run there.\n' +
        `Create a separate dataset (for example "${DEFAULT_DATASET}") and use that.`,
    )
  }
  if (!token) {
    throw new ProvisionError(
      'SANITY_E2E_PROJECT_ID is set, but SANITY_E2E_TOKEN is not.\n' +
        'Create an Editor token for the project, then set it in the shell or in e2e/.env.local.',
    )
  }

  const status = await checkAccess({projectId, dataset, token})
  if (status === 404) {
    throw new ProvisionError(
      `Project ${projectId} or its dataset "${dataset}" was not found.\n` +
        'These tests never create datasets in your project. Create it yourself, then run them again.',
    )
  }
  if (status === 401 || status === 403) {
    throw new ProvisionError(
      `SANITY_E2E_TOKEN cannot write to dataset "${dataset}" in project ${projectId} (HTTP ${status}).\n` +
        'It must be an Editor token that belongs to that project.',
    )
  }
  if (status !== null) {
    throw new ProvisionError(
      `Could not reach dataset "${dataset}" in project ${projectId} (${status ? `HTTP ${status}` : 'no response'}).`,
    )
  }
  return {projectId, dataset, token}
}

const readCachedProject = () => {
  if (!existsSync(PROJECT_FILE)) return null
  try {
    const project = JSON.parse(readFileSync(PROJECT_FILE, 'utf8'))
    const timeLeft = Date.parse(project.expiresAt) - Date.now()
    return timeLeft > MIN_TIME_LEFT ? project : null
  } catch {
    return null
  }
}

const createThrowAwayProject = async () => {
  const require = createRequire(import.meta.url)
  const sanityBin = join(dirname(require.resolve('sanity/package.json')), 'bin', 'sanity')

  // without a token or the developer's own CLI config, the project is created anonymously
  const env = {...process.env, SANITY_CLI_CONFIG_PATH: CLI_CONFIG_FILE}
  delete env.SANITY_AUTH_TOKEN

  let projectId
  try {
    const {stdout} = await promisify(execFile)(
      process.execPath,
      [sanityBin, 'new', 'next-redirects e2e', '--no-scaffold', '--yes', '--json'],
      {cwd: CACHE_DIR, env},
    )
    projectId = JSON.parse(stdout).projectId
  } catch (err) {
    const output = `${err?.stdout ?? ''}${err?.stderr ?? ''}`
    if (/rate limit|429/i.test(output)) {
      throw new ProvisionError(
        'Sanity limits how many projects one machine can create, and that limit is reached.\n' +
          'Try again later, or set SANITY_E2E_PROJECT_ID to use an existing project.',
      )
    }
    throw new ProvisionError(
      '`sanity new` failed. Its output is hidden because it can contain credentials.\n' +
        'Check your connection, or set SANITY_E2E_PROJECT_ID to use an existing project.',
    )
  }

  // the JSON output omits the token; the CLI stores it in its user config
  const config = existsSync(CLI_CONFIG_FILE) ? JSON.parse(readFileSync(CLI_CONFIG_FILE, 'utf8')) : {}
  const record = config.unclaimedProjects?.[projectId]
  if (!record?.token || !record.dataset || !record.expiresAt) {
    throw new ProvisionError('The project was created, but the CLI did not save its credentials.')
  }

  const {dataset, token, expiresAt} = record
  return {projectId, dataset, token, expiresAt}
}

const useThrowAwayProject = async (fresh) => {
  const cached = fresh ? null : readCachedProject()
  if (cached) {
    const status = await checkAccess(cached)
    if (status === null) {
      console.log(`Reusing throw-away project ${cached.projectId} (expires ${cached.expiresAt}).`)
      return cached
    }
    // only these mean the project is gone; creating another on a network error would waste the limit
    if (![401, 403, 404].includes(status)) {
      throw new ProvisionError(
        `Could not reach the cached throw-away project (${status ? `HTTP ${status}` : 'no response'}).`,
      )
    }
  }

  const project = await createThrowAwayProject()
  writePrivateJson(PROJECT_FILE, project)
  console.log(`Created throw-away project ${project.projectId} (expires ${project.expiresAt}).`)

  const status = await checkAccess(project)
  if (status !== null) {
    throw new ProvisionError(
      `The new project is not usable yet (${status ? `HTTP ${status}` : 'no response'}). Run the tests again.`,
    )
  }
  return project
}

const provision = async () => {
  mkdirSync(CACHE_DIR, {recursive: true, mode: 0o700})
  // a failed run must not leave an earlier target behind
  rmSync(TARGET_FILE, {force: true})
  // variables already set in the shell win
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE)

  const fresh = process.argv.includes('--fresh')
  const providedId = process.env.SANITY_E2E_PROJECT_ID?.trim()
  if (providedId && fresh) {
    throw new ProvisionError(
      '--fresh creates a throw-away project, so it cannot be used with SANITY_E2E_PROJECT_ID.',
    )
  }

  const {projectId, dataset, token} = providedId
    ? await useProvidedProject(providedId)
    : await useThrowAwayProject(fresh)
  writePrivateJson(TARGET_FILE, {projectId, dataset, token})
  console.log(`e2e target: project ${projectId}, dataset "${dataset}".`)
}

try {
  await provision()
} catch (err) {
  console.error(
    err instanceof ProvisionError ? err.message : `Provisioning failed unexpectedly (${err?.name}).`,
  )
  process.exit(1)
}
