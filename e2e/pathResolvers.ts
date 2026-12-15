import type {PathResolvers} from 'sanity-plugin-next-redirects'

// Shared by the Studio and the `generateRedirects` tests, as consumers do.
// `e2eNote` has no resolver on purpose.
export const pathResolvers: PathResolvers = {
  e2ePage: (doc) => `/${doc.slug.current}`,
  e2eArticle: (doc) => `/articles/${doc.slug.current}`,
}
