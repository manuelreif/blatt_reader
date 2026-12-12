interface ImportMetaEnv {
  /** 'public' or 'private' (default), see src/edition.ts; vite.config.ts sets it from the build mode */
  readonly VITE_EDITION?: string
  /** OAuth client id for the Google Drive sync (public, built into the app). Without it the Drive features stay hidden. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** public edition: API key for Google's picker (restricted at Google), from VITE_PUBLIC_GOOGLE_API_KEY */
  readonly VITE_GOOGLE_API_KEY?: string
  /** public edition: Google Cloud project number for the picker, from VITE_PUBLIC_GOOGLE_APP_ID */
  readonly VITE_GOOGLE_APP_ID?: string
}
