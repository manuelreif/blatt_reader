// What the app needs to know about the device. Only for things a feature test cannot tell.

/**
 * iPad or iPhone, in any browser: they all run on WebKit there. Safari on the iPad calls itself a Mac;
 * no Mac has a touch screen, that tells them apart.
 */
export function isAppleTouch(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean {
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1)
}

/** Started from its icon like an app, without the browser's bars. */
export function runningStandalone(win: Window = window): boolean {
  return (
    win.matchMedia?.('(display-mode: standalone)').matches ||
    win.matchMedia?.('(display-mode: fullscreen)').matches ||
    (win.navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}
