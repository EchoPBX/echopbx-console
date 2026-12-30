export const platformRootLabel = 'EchoPBX settings'
export type Crumb = { label: string; to?: string }
export type NavLink = { title: string; url: string }
export type NavSection = { label: string; items: NavLink[] }

export const isPlatformPath = (pathname: string) => pathname === '/platform' || pathname.startsWith('/platform/')

export const isPathActive = (pathname: string, url: string) =>
  url === '/' ? pathname === '/' : pathname === url || pathname.startsWith(`${url}/`)

const decode = (value: string) => { try { return decodeURIComponent(value) } catch { return value } }

function pageCrumbs(pathname: string): Crumb[] {
  const [first = '', second, third] = pathname.split('/').filter(Boolean)
  const nested = (label: string, to: string, child?: string): Crumb[] => child ? [{ label, to }, { label: child }] : [{ label }]
  switch (first) {
    case '': return [{ label: 'Call desk' }]
    case 'address-book': return [{ label: 'Address book' }]
    case 'history': return [{ label: 'Call history' }]
    case 'extensions': return nested('Extensions', '/extensions', second && 'Extension')
    case 'sip-trunks': return [{ label: 'SIP trunks' }]
    case 'tenant-links': return [{ label: 'Tenant links' }]
    case 'users': return nested('Members', '/users', second && 'Member')
    case 'dialplan':
      if (!second) return [{ label: 'Dialplan' }]
      if (!third) return [{ label: 'Dialplan', to: '/dialplan' }, { label: decode(second) }]
      // The route editor has its own guarded link back to the context.
      return [{ label: 'Dialplan' }, { label: decode(second) }, { label: decode(third) }]
    case 'settings': return second === 'roles' ? [{ label: 'Roles' }] : [{ label: 'Not found' }]
    case 'platform':
      if (second === 'tenants') return nested('Tenants', '/platform/tenants', third && 'Tenant')
      if (second === 'users') return [{ label: 'All users' }]
      if (second === 'system-state') return [{ label: 'System state' }]
      return [{ label: 'Not found' }]
    default: return [{ label: 'Not found' }]
  }
}

/** Breadcrumb for a route. It always starts with the tenant or the platform area. */
export function routeCrumbs(pathname: string, tenantName = 'EchoPBX'): Crumb[] {
  const root = isPlatformPath(pathname) ? { label: platformRootLabel, to: '/platform/tenants' } : { label: tenantName, to: '/' }
  return [root, ...pageCrumbs(pathname)]
}

export const documentTitle = (crumbs: Crumb[]) => crumbs.map(crumb => crumb.label).join(' · ')

export function navSections(pathname: string, can: (permission: string) => boolean): NavSection[] {
  if (isPlatformPath(pathname)) {
    return [{ label: 'Platform', items: [
      { title: 'Tenants', url: '/platform/tenants' },
      { title: 'All users', url: '/platform/users' },
      { title: 'System state', url: '/platform/system-state' },
    ] }]
  }
  const when = (allowed: boolean, title: string, url: string): NavLink[] => allowed ? [{ title, url }] : []
  return [
    { label: 'Workspace', items: [
      { title: 'Call desk', url: '/' },
      ...when(can('calls.make_call'), 'Address book', '/address-book'),
      ...when(can('calls.history.view') || can('calls.make_call') || can('calls.register_extension'), 'Call history', '/history'),
    ] },
    { label: 'Phone system', items: [
      ...when(can('extensions.manage'), 'Extensions', '/extensions'),
      ...when(can('trunks.manage'), 'SIP trunks', '/sip-trunks'),
      ...when(can('extensions.manage'), 'Tenant links', '/tenant-links'),
      ...when(can('dialplans.manage'), 'Dialplan', '/dialplan'),
    ] },
    { label: 'Organization', items: [
      ...when(can('users.manage'), 'Members', '/users'),
      ...when(can('system.roles.manage'), 'Roles', '/settings/roles'),
    ] },
  ].filter(section => section.items.length > 0)
}
