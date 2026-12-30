import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { ArrowLeftIcon, ChevronLeftIcon } from 'lucide-react'
import { NavGroup } from '@/components/nav-group'
import { NavUser } from '@/components/nav-user'
import { SidebarMark, TenantSwitcher } from '@/components/tenant-switcher'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from '@/components/ui/sidebar'
import { isPlatformPath, navSections, platformRootLabel } from '@/lib/navigation'
import { useSession } from '@/lib/session'

export function AppSidebar({ onLogout, callActive, ...props }: React.ComponentProps<typeof Sidebar> & { onLogout: () => void; callActive: boolean }) {
  const { toggleSidebar, state, setOpenMobile } = useSidebar()
  const { can, profile, tenant } = useSession()
  const { pathname } = useLocation()
  const platform = isPlatformPath(pathname)
  const expanded = state === 'expanded'

  useEffect(() => { setOpenMobile(false) }, [pathname, setOpenMobile])

  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      <SidebarHeader>
        {!platform ? <TenantSwitcher callActive={callActive} /> : <>
          <div className="flex h-14 items-center gap-2 px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
            <SidebarMark />
            <span className="truncate text-sm font-medium group-data-[collapsible=icon]:hidden">{platformRootLabel}</span>
          </div>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip={tenant ? `Back to ${tenant.name}` : 'Choose a tenant'}>
                <Link to={tenant ? '/' : '/select-tenant'} onClick={() => setOpenMobile(false)}>
                  <ArrowLeftIcon />
                  <span>{tenant ? `Back to ${tenant.name}` : 'Choose a tenant'}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </>}
      </SidebarHeader>
      <SidebarContent className="relative">
        {navSections(pathname, can).map(section => <NavGroup key={section.label} {...section} />)}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
          title={expanded ? 'Collapse navigation' : 'Expand navigation'}
          className="absolute right-[-0.625rem] top-1/2 z-20 hidden h-11 w-5 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-sidebar-border bg-sidebar text-sidebar-foreground/55 transition-colors hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring md:flex"
        >
          <ChevronLeftIcon className={`size-3.5 transition-transform ${expanded ? '' : 'rotate-180'}`} />
        </button>
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={{ name: profile.name, email: profile.email, avatar: '' }} onLogout={onLogout} callActive={callActive} />
      </SidebarFooter>
    </Sidebar>
  )
}
