export function getPostAuthPath(location) {
  const from = location?.state?.from
  const candidate = typeof from === 'string'
    ? from
    : from?.pathname
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : '/dashboard'

  if (!candidate.startsWith('/') || candidate.startsWith('//')) return '/dashboard'
  if (/^\/(login|register|forgot-password|reset-password)(\/|$)/.test(candidate)) return '/dashboard'
  return candidate
}
