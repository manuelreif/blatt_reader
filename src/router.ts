import { useEffect, useState } from 'react'

export type Route =
  | { name: 'library' }
  | { name: 'read'; bookId: string; cfi?: string }
  | { name: 'vocab'; termId?: string }
  | { name: 'quiz'; bookId?: string }
  | { name: 'enrich' }
  /** section: id of a part of the settings to scroll to (e.g. 'deepl') */
  | { name: 'settings'; section?: string }
  /** setup assistant (public edition: also shown on first start, src/onboarding/Onboarding.tsx) */
  | { name: 'setup' }

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?')
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  const params = new URLSearchParams(query)
  switch (parts[0]) {
    case 'read':
      return parts[1] ? { name: 'read', bookId: parts[1], cfi: params.get('cfi') ?? undefined } : { name: 'library' }
    case 'vocab':
      return { name: 'vocab', termId: parts[1] }
    case 'quiz':
      return { name: 'quiz', bookId: parts[1] }
    case 'enrich':
      return { name: 'enrich' }
    case 'settings':
      return parts[1] ? { name: 'settings', section: parts[1] } : { name: 'settings' }
    case 'setup':
      return { name: 'setup' }
    default:
      return { name: 'library' }
  }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'read':
      return `#/read/${encodeURIComponent(route.bookId)}${route.cfi ? `?cfi=${encodeURIComponent(route.cfi)}` : ''}`
    case 'vocab':
      return route.termId ? `#/vocab/${encodeURIComponent(route.termId)}` : '#/vocab'
    case 'quiz':
      return route.bookId ? `#/quiz/${encodeURIComponent(route.bookId)}` : '#/quiz'
    case 'library':
      return '#/'
    case 'settings':
      return route.section ? `#/settings/${encodeURIComponent(route.section)}` : '#/settings'
    default:
      return `#/${route.name}`
  }
}

export function navigate(route: Route) {
  location.hash = href(route)
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parseHash(location.hash))
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  return route
}
