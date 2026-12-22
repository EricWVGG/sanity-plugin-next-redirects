import {readFileSync} from 'node:fs'
import {join} from 'node:path'

type Target = {projectId: string; dataset: string; token: string}

/** The project chosen by `provision.mjs` for this run. */
export const readTarget = (): Target => {
  try {
    return JSON.parse(readFileSync(join(import.meta.dirname, '.cache/target.json'), 'utf8'))
  } catch {
    throw new Error('No e2e project. Start the tests with `pnpm run test:e2e`.')
  }
}
