# AGENTS.md

Notes for AI agents working on `sanity-plugin-next-redirects`. Read this before changing code. `README.md` is the user-facing documentation; this file covers how the package works internally.

## What this package does

It's a Sanity Studio (v5/v6/v7) plugin plus a small server-side helper for Next.js:

1. **In Sanity Studio**, it registers a `redirect` document type and replaces the default **Publish** action on selected document types. If publishing would change a document's URL, it asks the editor (or skips asking, with `suppressDialog`) whether to create a `redirect` document from the old path to the document.
2. **In Next.js**, `generateRedirects(client, pathResolvers)` fetches every `redirect` document and turns it into Next's `redirects()` format (`{source, destination, permanent}`).

A redirect stores a **reference** to the destination document, not a path. The destination path is computed when Next builds, so a redirect always points to the document's *current* URL. Redirects don't chain.

## The central concept: `pathResolvers`

```ts
type PathResolver = (doc: any) => string
type PathResolvers = Record<string, PathResolver> // key = Sanity document type name
```

The consumer writes one `pathResolvers` object and passes it to both the Studio plugin and `generateRedirects`. Its keys do four jobs:

- They choose which document types get the custom Publish action (`sanityPluginNextRedirects.tsx`).
- They become the `to:` list of the `destination` reference field in the generated schema (`redirectSchema.ts`).
- The Publish action uses them to compute old and new paths (`resolvePath(published)` vs. `resolvePath(draft)`).
- `generateRedirects` uses them to turn `doc.destination` into a path.

In the Studio, resolvers receive full documents. In `generateRedirects`, they receive whatever `redirectQuery` projects for `destination`. By default that's only `{_type, slug}`. A resolver that needs other fields (a date, for example) needs a custom query, passed as the third argument to `generateRedirects`.

## Source layout (`src/`)

| File | Role |
| --- | --- |
| `index.ts` | Public exports. Everything exported here is public API. |
| `sanityPluginNextRedirects.tsx` | `definePlugin`. Applies option defaults, registers the schema via `withRedirectSchema`, and swaps the `publish` action for `PublishAndCreateRedirect` on document types that have a key in `pathResolvers`. |
| `PublishAndCreateRedirect.tsx` | The document action (React hook-based). Compares paths, shows the dialog, deletes circular redirects, creates the redirect doc through `context.getClient`, shows an optional toast, and then publishes. |
| `DefaultDialogBox.tsx` | Default dialog UI (`@sanity/ui` + `styled-components`). Consumers can replace it with `dialogBoxComponent`, which receives `DialogBoxProps`. |
| `redirectSchema.ts` | `createRedirectSchema(types, documentTitleKey)` builds the `redirect` type. `withRedirectSchema(options)` is the schema-types reducer, and uses `customRedirectSchema` when one is provided. |
| `sampleRedirectSchema.ts` | Hardcoded example schema that consumers copy. It isn't used internally. Keep it in sync with `createRedirectSchema`. |
| `redirectQuery.ts` | Default GROQ query (`defineQuery` from `next-sanity`). |
| `generateRedirects.ts` | Next.js helper. It runs in `next.config.ts` (Node), not in the Studio. |
| `Icons.tsx` | 307/308 preview icons for the redirect list. |
| `types.ts` | `SanityNextRedirectsOptions`, `DialogBoxProps`, `PathResolver(s)`, `RedirectTypeEnum`. |

The root files `sanity.json` and `v2-incompatible.js` are plugin-kit boilerplate that shows an "incompatible" dialog in Sanity v2. Leave them alone.

## Redirect document contract

The tooling depends on these fields. A custom schema must keep them:

- `url`: string, a relative path beginning with `/`. It's validated with `regex` from `sanity-advanced-validators`.
- `destination`: reference to a document whose type is a key in `pathResolvers`.
- `redirectType`: `'PERMANENT' | 'TEMPORARY'`. `permanent: true` means 308 and `false` means 307 in Next.

The schema name defaults to `redirect`. With `customRedirectSchema`, the plugin creates documents under `customRedirectSchema.name` (`redirectSchemaName`). However, `redirectQuery` and the circular-redirect check in `PublishAndCreateRedirect` have `_type == 'redirect'` hardcoded.

## Plugin options (`SanityNextRedirectsOptions`)

Defaults are applied in `componentConfigWithDefaults` in `sanityPluginNextRedirects.tsx`:

- `pathResolvers` (required)
- `apiVersion`: default `'2025-08-25'`
- `toastMessage`: typed as required, but in practice optional (no toast is shown when it's empty)
- `toastDuration`: default `10000`
- `dialogBoxComponent`: default `DefaultDialogBox`
- `documentTitleKey`: default `'title'`, used for the redirect preview subtitle
- `hideRedirectType`: default `false`
- `customRedirectSchema`
- `suppressDialog`: default `false`
- `debug`: uses `alert()` to report each step of the Publish action
- `redirectSchemaName`: derived internally, not set by users

To add an option: add it to `types.ts`, destructure it and give it a default in `componentConfigWithDefaults`, use it where needed, and document it in `README.md`.

## Publish action flow (`PublishAndCreateRedirect`)

1. `onHandle` → `checkForSlugChange(draft, published)`.
2. With no published version (first publish), or when the old and new paths match, it runs `publishNow()`.
3. When the path changed and `suppressDialog` is set, it runs `createRedirectAndPublish()` without showing the dialog. Otherwise it stores `redirectPath`/`destinationPath`/`destination` in state and opens the dialog.
4. `createRedirectAndPublish`:
   - deletes any existing `redirect` whose `url` equals the new path, so the new path doesn't redirect back to itself
   - creates the redirect document (`destination._ref = id`)
   - shows the toast if one is configured
   - calls `publishNow()`
5. `publishNow` calls the Studio's own publish action (`publish.onHandle()`), then resets state.

`PublishAndCreateRedirect(context, config, publishAction)` wraps the Studio's built-in publish action instead of calling `useDocumentOperation`, which Sanity 7 no longer exports from `sanity`. Label, disabled state, validation, permissions and shortcut all come from the wrapped action; when it returns `null`, so does this one.

It is a factory that returns the action component, so hooks are called inside the returned function.

## Build and tooling

- Package manager: pnpm (`packageManager` field in `package.json` pins the version; `pnpm-lock.yaml` is the committed lockfile — there is no `package-lock.json`). Use `pnpm install`, not `npm install`.
- Framework: `@sanity/plugin-kit` + `@sanity/pkg-utils`. Output goes to `dist/` as CJS and ESM, plus `.d.ts`.
- `pnpm run build` runs `plugin-kit verify-package` and then `pkg-utils build --strict --check --clean`. Run it after any change. It's the main correctness check, covering types and API Extractor.
- `pnpm run watch` / `pnpm run link-watch` (yalc) test the plugin in a real Studio by hand.
- `pnpm run test:e2e` runs the end-to-end tests. See the next section.
- `pkg-utils` treats everything in `dependencies` and `peerDependencies` as external by default (never bundled into `dist/index.js`) — don't add an `external`/`externals` override to `package.config.ts` expecting to force-bundle a peer; its `external` config can only add to that default list, not remove from it. The API Extractor release-tag rules are turned off, but exported symbols still use a `/** ... @public */` JSDoc block by convention.
- TypeScript is strict with `moduleResolution: bundler` and `jsx: preserve`.
- Style is set by Prettier (`.prettierrc`: no semicolons, single quotes, no bracket spacing, 100 cols) and ESLint (`eslint-config-sanity`). Match the existing formatting.
- Peer dependencies are `sanity` ^5 || ^6 || ^7, `react` ^19, `next-sanity` ^13, `styled-components` ^6.1, `@sanity/ui`, and `@sanity/icons` — anything singleton-sensitive (shares React context/theming with the Studio) or that the README tells consumers to install themselves. They're also pinned in `devDependencies` so local builds don't depend on peer-auto-install. `next-sanity` supplies `defineQuery` and the `SanityClient` type. Plain bundled utilities (`pluralize-esm`, `sanity-advanced-validators`) stay in `dependencies` only.
- `package.json` has a `pnpm.onlyBuiltDependencies: ["esbuild"]` allowlist so `pnpm install` runs esbuild's postinstall script (which links its platform binary) without an interactive `pnpm approve-builds` prompt. Add a new entry here, don't run `pnpm approve-builds` and leave it unrecorded, if another dependency needs its install script allowed.
- Publishing: `pnpm run publish` (`prepublishOnly` builds first; the script still shells out to `npm login` since pnpm has no login command of its own, then runs `pnpm publish`).

## End-to-end tests (`e2e/`)

`pnpm run test:e2e` builds the package, chooses a Sanity project (`e2e/provision.mjs`), and runs Playwright against a small Studio (`e2e/studio`) that loads the plugin from `dist/`. One-time setup: `pnpm exec playwright install chromium`. The tests cover the installed Sanity version only.

- **Project.** By default the tests create an anonymous throw-away project with `sanity new`, which accepts Sanity's Terms of Service. Sanity deletes it after 72 hours. It is cached in `e2e/.cache` and reused until less than 2 hours remain. `pnpm run test:e2e:fresh` forces a new one, but creation is rate limited per machine.
- **Your own project.** Set these in the shell or in `e2e/.env.local` (gitignored):
  - `SANITY_E2E_PROJECT_ID`: the project to use.
  - `SANITY_E2E_TOKEN`: an Editor token. Required with a project ID.
  - `SANITY_E2E_DATASET`: default `next-redirects-e2e`. It must already exist. `production` is refused because the tests delete documents: every `redirect`, `customRedirect`, `e2ePage`, `e2eArticle` and `e2eNote` in the dataset.
  - The project must also allow the CORS origin `http://localhost:3333` with credentials.
- **Port 3333 must be free.** It is one of the two origins an unclaimed project allows, and the tests never reuse a running Studio.
- **Secrets.** Files in `e2e/.cache` contain tokens. Keep Playwright tracing off, and never print the token, the claim link, or raw `sanity new` output. Playwright puts the full URL in navigation errors, so open the Studio only through `openDocument` in `e2e/helpers.ts`, which hides it.
- One test is an expected failure: the circular-redirect check ignores custom schema names (see "Redirect document contract"). If you fix that, remove its `test.fail()`.

## Versioning and releases

The package follows standard [semver](https://semver.org/):

- **Patch** (`1.0.x`): bug fixes only.
- **Minor** (`1.x.0`): a new plugin option, export, or other backward-compatible feature. Widening a peer range to a new major (e.g. adding `^8.0.0` to `sanity`) is a minor bump.
- **Major** (`x.0.0`): any breaking change — a removed or renamed export or option, a changed signature or default, a change to the redirect document contract or to behavior that existing users rely on, or dropping a supported major from any `peerDependencies` range.

Before any release, update `version` in `package.json` yourself; don't wait to be asked:

1. Find what is already released: `npm view sanity-plugin-next-redirects version`, and `git describe --tags --abbrev=0` if the repo has tags (releases up to 0.4.1 were not tagged).
2. Review the changes since then (`git log <last-release>..HEAD`, `git diff`) and pick the highest bump the rules above call for.
3. Edit `version` in `package.json`. Bump once per release: if `version` is already ahead of the last release, don't bump it again unless the new changes call for a bigger bump.
4. Tell the user which bump you chose and why.

Don't commit, tag, or run `pnpm run publish` unless the user asks (`prepublishOnly` runs the build).

## Known quirks and gotchas

- `generateRedirects` imports from `next-sanity`, and so does `redirectQuery`. The whole package therefore needs `next-sanity` even when it's used only in the Studio.
- `sampleRedirectSchema.ts` has the icon import commented out on purpose. It's meant to be copied into consumer projects, where the import path would be `sanity-plugin-next-redirects`.
