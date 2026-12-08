interface ImportMetaEnv {
  /** 'public' or 'private' (default), see src/edition.ts; vite.config.ts sets it from the build mode */
  readonly VITE_EDITION?: string
  /** OAuth client id for the Google Drive sync (public, built into the app). Without it the Drive features stay hidden. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
}
