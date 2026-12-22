import {join} from 'node:path'
import {defineConfig, devices} from '@playwright/test'
import {readTarget} from './target'

const {projectId, dataset} = readTarget()

export default defineConfig({
  testDir: import.meta.dirname,
  outputDir: join(import.meta.dirname, 'test-results'),
  reporter: 'list',
  // every test shares one dataset
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: {timeout: 20_000},
  use: {
    actionTimeout: 20_000,
    baseURL: 'http://localhost:3333',
    // a trace would contain the token
    trace: 'off',
  },
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}],
  webServer: {
    // 3333 is one of the two origins that CORS allows on an unclaimed project
    command: '../../node_modules/.bin/sanity dev --port 3333',
    cwd: join(import.meta.dirname, 'studio'),
    url: 'http://localhost:3333',
    env: {SANITY_STUDIO_PROJECT_ID: projectId, SANITY_STUDIO_DATASET: dataset},
    // never test against some other Studio
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
