// Which edition this build is. One code base, two deployments (docs/veroeffentlichen.md):
//
// - 'private': the owner's instance. Password gate, the server's DeepL key, Google Drive with the
//   folder sync (scope drive.readonly, fine for a handful of users without Google's review).
// - 'public': for everyone, on its own domain. No password, every device brings its own DeepL and
//   Gemini key (setup assistant on first start), books from Google Drive only through Google's file
//   picker, plus the optional sync of vocabulary and picked books through the app's own Drive folder
//   (scope drive.file: no "unverified app" screen, no 100-user cap).
//
// Set at build time: `vite build --mode public` (vite.config.ts defines VITE_EDITION from the mode),
// or VITE_EDITION=public for the dev server. Everything edition-specific asks `features`, never the
// edition name directly, so a feature can later move between editions in one place.

export type Edition = 'private' | 'public'

/** how Google Drive is used: folder sync with drive.readonly, or single files from Google's picker */
export type DriveMode = 'folders' | 'picker'

export interface EditionFeatures {
  edition: Edition
  driveMode: DriveMode
  /** the server may have its own DeepL key (DEEPL_API_KEY); public: every device needs its own */
  serverDeeplKey: boolean
  /** settings field for the optional APP_TOKEN of /api/translate (pointless behind the password gate or with own keys) */
  appTokenField: boolean
  /** setup assistant on first start: keys, installation */
  onboarding: boolean
  /** the app sits behind the password gate (texts like "after logging in") */
  passwordGate: boolean
  /** the build has an imprint page (/impressum, server/pages.ts); the owner's instance needs none */
  imprint: boolean
}

export function featuresFor(edition: Edition): EditionFeatures {
  const pub = edition === 'public'
  return {
    edition,
    driveMode: pub ? 'picker' : 'folders',
    serverDeeplKey: !pub,
    appTokenField: !pub,
    onboarding: pub,
    passwordGate: !pub,
    imprint: pub,
  }
}

export const parseEdition = (value: string | undefined): Edition => (value?.trim() === 'public' ? 'public' : 'private')

export const EDITION: Edition = parseEdition(import.meta.env?.VITE_EDITION)

export const features: EditionFeatures = featuresFor(EDITION)
