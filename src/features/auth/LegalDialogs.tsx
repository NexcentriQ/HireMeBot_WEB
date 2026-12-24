import { useState } from 'react'
import { InfoDialog } from '@/components/ui/InfoDialog'

export type LegalDoc = 'terms' | 'privacy'

const COPY: Record<LegalDoc, { title: string; description: string }> = {
  terms: {
    title: 'Terms of Service',
    description: 'The HireMeBot Terms of Service are being finalized. A published version will be linked here soon.'
  },
  privacy: {
    title: 'Privacy Policy',
    description: 'The HireMeBot Privacy Policy is being finalized. A published version will be linked here soon.'
  }
}

/**
 * The legal documents are not published yet (a store-release blocker, see
 * docs/APP_STORE_READINESS.md), so the links explain that instead of opening a
 * fake page. Once URLs exist this opens them in the system browser.
 */
export function useLegalDialog() {
  const [doc, setDoc] = useState<LegalDoc | null>(null)
  const dialog = <InfoDialog open={doc !== null} onClose={() => setDoc(null)} title={doc ? COPY[doc].title : undefined} description={doc ? COPY[doc].description : undefined} />
  return { open: setDoc, dialog }
}
