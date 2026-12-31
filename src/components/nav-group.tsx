import { Link, useLocation } from 'react-router'
import {
  ActivityIcon, AudioLinesIcon, BookUserIcon, Building2Icon, CableIcon, LayoutDashboardIcon, Link2Icon,
  PanelsTopLeftIcon, ShieldIcon, UsersRoundIcon, WorkflowIcon, type LucideIcon,
} from 'lucide-react'
import { isPathActive, type NavSection } from '@/lib/navigation'
import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar'

const icons: Record<string, LucideIcon> = {
  '/': LayoutDashboardIcon,
  '/address-book': BookUserIcon,
  '/history': AudioLinesIcon,
  '/extensions': PanelsTopLeftIcon,
  '/outside-lines': CableIcon,
  '/tenant-links': Link2Icon,
  '/call-flows': WorkflowIcon,
  '/users': UsersRoundIcon,
  '/settings/roles': ShieldIcon,
  '/platform/tenants': Building2Icon,
  '/platform/users': UsersRoundIcon,
  '/platform/system-state': ActivityIcon,
}

export function NavGroup({ label, items }: NavSection) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarMenu>
        {items.map(item => {
          const Icon = icons[item.url]
          const active = isPathActive(pathname, item.url)
          return (
            <SidebarMenuItem key={item.url}>
              <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                <Link to={item.url} aria-current={active ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                  {Icon && <Icon />}
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}
