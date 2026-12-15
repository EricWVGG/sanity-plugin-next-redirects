import {defineConfig, defineField, defineType} from 'sanity'
import {structureTool} from 'sanity/structure'
import {createRedirectSchema, sanityPluginNextRedirects} from 'sanity-plugin-next-redirects'
import {pathResolvers} from '../pathResolvers'

const projectId = process.env.SANITY_STUDIO_PROJECT_ID!
const dataset = process.env.SANITY_STUDIO_DATASET!

const types = ['e2ePage', 'e2eArticle', 'e2eNote'].map((name) =>
  defineType({
    name,
    type: 'document',
    fields: [
      defineField({name: 'title', type: 'string'}),
      defineField({name: 'slug', type: 'slug', options: {source: 'title'}}),
      defineField({name: 'section', type: 'string'}),
    ],
  }),
)

const customRedirectSchema = {
  ...createRedirectSchema(Object.keys(pathResolvers)),
  name: 'customRedirect',
  title: 'Custom redirects',
}

const workspace = (
  name: string,
  options: Partial<Parameters<typeof sanityPluginNextRedirects>[0]> = {},
) => ({
  name,
  title: name,
  basePath: `/${name}`,
  projectId,
  dataset,
  schema: {types},
  plugins: [
    structureTool(),
    sanityPluginNextRedirects({pathResolvers, toastMessage: 'Redirect created', ...options}),
  ],
})

export default defineConfig([
  workspace('default'),
  workspace('suppressed', {suppressDialog: true}),
  workspace('custom', {customRedirectSchema}),
])
