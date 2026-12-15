import {useState, useMemo} from 'react'
import type {
  DocumentActionDescription,
  DocumentActionProps,
  DocumentActionsContext,
  SanityDocument,
  DocumentActionComponent,
} from 'sanity'
import {useToast} from '@sanity/ui/toast'
import type {SanityNextRedirectsOptions, RedirectTypeEnum} from './types'
import {DefaultDialogBox} from './DefaultDialogBox'

/**
 * A document action that detects whether a redirect should be generated.
 * Wraps the Studio’s own publish action, which still does the publishing, so validation,
 * permissions and releases behave as they do without this plugin.
 * @public
 */

export const PublishAndCreateRedirect =
  (
    context: DocumentActionsContext,
    config: SanityNextRedirectsOptions,
    publishAction: DocumentActionComponent,
  ) =>
  (props: DocumentActionProps): DocumentActionDescription | null => {
    const {
      toastMessage,
      toastDuration,
      pathResolvers,
      apiVersion,
      hideRedirectType,
      redirectSchemaName,
      debug,
      suppressDialog,
    } = config

    const DialogBox = config.dialogBoxComponent ?? DefaultDialogBox

    const {id} = props
    const publish = publishAction(props)
    const toast = useToast()
    const [isDialogOpen, setDialogOpen] = useState(false)

    const [redirectPath, setRedirectPath] = useState<string | null>(null)
    // this is the path that will go in the new Redirect entry
    const [destinationPath, setDestinationPath] = useState<string | null>(null)
    // this is just UI so the user knows what's going on
    const [destination, setDestination] = useState<SanityDocument>()
    // this is the destination for the new redirect
    const [redirectType, setRedirectType] = useState<RedirectTypeEnum>('PERMANENT')

    const client = useMemo(
      () =>
        context.getClient({
          apiVersion: apiVersion!,
        }),
      [context],
    )

    const debugMessage = (message: string) => {
      if (debug) {
        alert(message)
      }
    }

    const checkForSlugChange = async (
      draft?: SanityDocument | null,
      published?: SanityDocument | null,
    ) => {
      if (!draft) {
        debugMessage('Error: Publishing without a draft. This should be unreachable.')
        publishNow()
        return
      }
      if (!published) {
        debugMessage('first time publishing this doc; proceed')
        publishNow()
        return
      }
      const resolvePath = pathResolvers[draft._type]
      const oldPath = resolvePath(published)
      const newPath = resolvePath(draft)
      if (oldPath === newPath) {
        debugMessage('no slug change; proceed')
        publishNow()
        return
      }
      if (suppressDialog) {
        debugMessage('slug change; proceed without modal check')
        void createRedirectAndPublish(draft, oldPath, newPath)
      } else {
        debugMessage('slug change; display proceed options')
        setRedirectPath(oldPath)
        setDestinationPath(newPath)
        setDestination(draft)
        setDialogOpen(true)
      }
    }

    const createRedirectAndPublish = async (
      destination: SanityDocument,
      redirectPath: string,
      destinationPath: string,
    ) => {
      if (!destination || !redirectPath || !destinationPath) {
        debugMessage('ERROR (should be unreachable')
        return
      }

      debugMessage(`checking circulars: ${destinationPath}`)
      const circularRedirects = await client.fetch(
        `*[_type == 'redirect' && url == $url] { _id }`,
        {
          url: destinationPath,
        },
      )
      if (circularRedirects.length) {
        debugMessage(JSON.stringify(circularRedirects))
        await Promise.all(circularRedirects.map((r: {_id: string}) => client.delete(r._id)))
      }

      await client.create({
        _type: redirectSchemaName!,
        destination: {
          _ref: id,
          _type: destination._type,
        },
        redirectType,
        url: redirectPath,
      })

      if (!!toastMessage) {
        toast.push({
          title: toastMessage,
          duration: toastDuration,
        })
      }
      publishNow()
    }

    const publishNow = () => {
      debugMessage('publishing')
      setDialogOpen(false)
      publish?.onHandle?.()
      debugMessage('publish executed')
      setRedirectPath(null)
      setDestinationPath(null)
    }

    const dateOfDocument = props.published?._createdAt
      ? new Date(props.published?._createdAt)
      : undefined

    let timeSinceCreated: number | null = null
    if (dateOfDocument) {
      timeSinceCreated = new Date().getTime() - dateOfDocument.getTime()
    }

    // the Studio offers no publish here (a release version, the published perspective)
    if (!publish) {
      return null
    }

    return {
      ...publish,
      onHandle: () => checkForSlugChange(props.draft, props.published),
      dialog: isDialogOpen &&
        !!redirectPath &&
        !!destinationPath && {
          type: 'dialog',
          onClose: () => setDialogOpen(false),
          header: 'Create a redirect?',
          content: !DialogBox ? (
            <p>Error: this should be unreachable!</p>
          ) : (
            <DialogBox
              timeSinceCreated={timeSinceCreated}
              redirectPath={redirectPath}
              destinationPath={destinationPath}
              closeDialogBox={() => setDialogOpen(false)}
              publishNow={publishNow}
              createRedirectAndPublish={() =>
                createRedirectAndPublish(destination!, redirectPath, destinationPath!)
              }
              redirectType={redirectType}
              setRedirectType={setRedirectType}
              hideRedirectType={hideRedirectType!}
            />
          ),
        },
    }
  }
