import {resolve} from 'node:path'
import {defineCliConfig} from 'sanity/cli'

const repoRoot = resolve(process.cwd(), '../..')

export default defineCliConfig({
  api: {
    projectId: process.env.SANITY_STUDIO_PROJECT_ID,
    dataset: process.env.SANITY_STUDIO_DATASET,
  },
  deployment: {autoUpdates: false},
  vite: (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: [
        // the built package, so the tests cover what gets published
        {
          find: /^sanity-plugin-next-redirects$/,
          replacement: resolve(repoRoot, 'dist/index.mjs'),
        },
        ...(Array.isArray(config.resolve?.alias)
          ? config.resolve.alias
          : Object.entries(config.resolve?.alias ?? {}).map(([find, replacement]) => ({
              find,
              replacement: replacement as string,
            }))),
      ],
    },
    // `forwardConsole` would print the Studio's own browser warnings between test results
    server: {...config.server, forwardConsole: false, fs: {...config.server?.fs, allow: [repoRoot]}},
  }),
})
