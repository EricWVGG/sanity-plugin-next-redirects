import {SanityClient} from 'next-sanity'
import type {PathResolvers} from './types'
import {redirectQuery as defaultRedirectQuery} from './redirectQuery'

type Redirect = {source: string; destination: string; permanent: boolean}

/**
 * Generates redirects.
 * @public
 */

export const generateRedirects = async (
  client: SanityClient,
  pathResolvers: PathResolvers,
  customRedirectQuery?: string
): Promise<Array<Redirect>> => {
  const data = await client.fetch(customRedirectQuery ?? defaultRedirectQuery)
  return data.reduce((acc: Array<Redirect>, doc: any) => {
    const resolvePath = pathResolvers[doc.destination?._type]
    if (!resolvePath) {
      return acc
    }
    return [
      ...acc,
      {
        source: doc.url,
        destination: resolvePath(doc.destination),
        permanent: doc.redirectType === 'PERMANENT',
      },
    ]
  }, [])
}
