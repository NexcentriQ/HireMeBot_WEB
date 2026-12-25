import * as Crypto from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import { fetch as streamingFetch } from 'expo/fetch'
import * as Sharing from 'expo-sharing'
import * as WebBrowser from 'expo-web-browser'
import { getAppConfig } from '@/config/env'
import { DocumentError, type DocumentDeps } from './documentService'

/**
 * Device implementation of `DocumentDeps` (Expo file system, sharing, browser).
 * Behaviour that needs a real device is listed in docs/MOBILE_TESTING.md.
 */

const DOCUMENT_DIR_NAME = 'documents'

function documentRoot(): Directory {
  return new Directory(Paths.cache, DOCUMENT_DIR_NAME)
}

/** Deletes every downloaded document. Called when the student area opens and when it closes (sign-out). */
export async function cleanupDocumentCache(): Promise<void> {
  try {
    const root = documentRoot()
    if (root.exists) root.delete()
  } catch {
    // Best effort: the OS clears the cache directory on low storage anyway.
  }
}

async function download({
  url,
  fileName,
  maxBytes,
  isAllowedUrl
}: Parameters<DocumentDeps['download']>[0]): ReturnType<DocumentDeps['download']> {
  const folder = new Directory(documentRoot(), Crypto.randomUUID())
  folder.create({ intermediates: true, idempotent: true })
  const file = new File(folder, fileName)
  const remove = async () => {
    try {
      if (folder.exists) folder.delete()
    } catch {
      // Best effort.
    }
  }

  try {
    // No Authorization header, ever: this is an external (signed) URL.
    const response = await streamingFetch(url.toString(), { headers: { 'Cache-Control': 'no-store' } })
    if (response.url && !isAllowedUrl(response.url)) throw new DocumentError('BLOCKED')
    if ([401, 403, 404, 410].includes(response.status)) throw new DocumentError('EXPIRED')
    if (!response.ok || !response.body) throw new DocumentError('FAILED')

    const declared = Number(response.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > maxBytes) throw new DocumentError('TOO_LARGE')

    file.create({ overwrite: true })
    const handle = file.open()
    let received = 0
    try {
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        received += value.byteLength
        if (received > maxBytes) {
          await reader.cancel()
          throw new DocumentError('TOO_LARGE')
        }
        await handle.writeBytes(value)
      }
    } finally {
      handle.close()
    }
    return { uri: file.uri, remove }
  } catch (err) {
    await remove()
    if (err instanceof DocumentError) throw err
    if (err instanceof TypeError) throw new DocumentError('OFFLINE')
    throw new DocumentError('FAILED')
  }
}

export function createNativeDocumentDeps(): DocumentDeps {
  return {
    allowedHosts: getAppConfig().documentHosts,
    openInBrowser: async (url) => {
      await WebBrowser.openBrowserAsync(url, { dismissButtonStyle: 'close', enableBarCollapsing: true })
    },
    download,
    isSharingAvailable: () => Sharing.isAvailableAsync(),
    share: (uri, { mimeType, dialogTitle }) => Sharing.shareAsync(uri, { mimeType, dialogTitle })
  }
}
