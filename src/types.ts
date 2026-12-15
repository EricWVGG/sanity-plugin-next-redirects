import type {SchemaTypeDefinition} from 'sanity'

export interface SanityNextRedirectsOptions {
  pathResolvers: PathResolvers
  apiVersion?: string
  toastMessage: string
  toastDuration?: number
  dialogBoxComponent?: (props: DialogBoxProps) => React.ReactElement
  documentTitleKey?: string
  hideRedirectType?: boolean
  customRedirectSchema?: SchemaTypeDefinition
  redirectSchemaName?: string
  suppressDialog?: boolean
  debug?: boolean
}

export type RedirectTypeEnum = 'PERMANENT' | 'TEMPORARY'

export type DialogBoxProps = {
  redirectPath: string
  destinationPath: string
  hideRedirectType: boolean
  redirectType: RedirectTypeEnum
  setRedirectType: (t: RedirectTypeEnum) => void
  timeSinceCreated?: number | null
  type?: string
  id?: string
  closeDialogBox: () => void
  createRedirectAndPublish: () => void
  publishNow: () => void
}

/**
 * Returns the URL path of a document.
 * @public
 */
export type PathResolver = (doc: any) => string

/**
 * Path resolvers, keyed by document type name.
 * @public
 */
export type PathResolvers = Record<string, PathResolver>
