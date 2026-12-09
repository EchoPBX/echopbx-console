import {
  AudioLinesIcon,
  BookUserIcon,
  HeadphonesIcon,
  LayoutDashboardIcon,
  WorkflowIcon,
  PanelsTopLeftIcon,
  Settings2Icon,
  UsersRoundIcon,
  ChevronLeftIcon,
  ActivityIcon,
} from "lucide-react"

import { NavMain } from "@/components/nav-main"
import { NavConfiguration } from "@/components/nav-configuration"
import { NavSecondary } from "@/components/nav-secondary"
import { NavUser } from "@/components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar"

const data = {
  navMain: [
    { title: "Call desk", url: "/", icon: <LayoutDashboardIcon />, isActive: true },
    { title: "Address book", url: "/address-book", icon: <BookUserIcon /> },
    { title: "Call history", url: "/history", icon: <AudioLinesIcon /> },
  ],
  configuration: [
    { title: "Users", url: "/users", icon: <UsersRoundIcon /> },
    { title: "Extensions", url: "/extensions", icon: <PanelsTopLeftIcon /> },
    { title: "Dialplan", url: "/dialplan", icon: <WorkflowIcon /> },
  ],
  navSecondary: [
    { title: "System settings", url: "/settings", icon: <Settings2Icon /> },
    { title: "Help & support", url: "/#help", icon: <HeadphonesIcon /> },
  ],
}
const configPermissionByURL: Record<string, string> = { '/users': 'users.manage', '/extensions': 'extensions.manage', '/dialplan': 'dialplans.manage' }

export function AppSidebar({ onLogout, isAdmin = false, permissions = [], user, ...props }: React.ComponentProps<typeof Sidebar> & { onLogout: () => void; isAdmin?: boolean; permissions?: string[]; user: { name: string; email: string } }) {
  const { toggleSidebar, state } = useSidebar()
  const expanded = state === "expanded"

  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      <SidebarHeader>
        <div className="flex h-14 w-full items-center justify-start px-2 group-data-[collapsible=icon]:h-[4.5rem] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <img
            src="/brand/echopbx-symbol.svg"
            alt="EchoPBX"
            className="h-10 w-[112px] object-contain object-left brightness-0 invert group-data-[collapsible=icon]:hidden"
          />
          <img
            src="/brand/echopbx-mark.svg"
            alt=""
            className="hidden size-8 object-contain brightness-0 invert group-data-[collapsible=icon]:block"
          />
        </div>
      </SidebarHeader>
      <SidebarContent className="relative">
        <NavMain items={data.navMain.filter(item => {
          if (item.url === '/history') return isAdmin || permissions.includes('calls.history.view') || permissions.includes('calls.make_call') || permissions.includes('calls.register_extension')
          if (item.url === '/address-book') return isAdmin || permissions.includes('calls.make_call')
          return true
        })} />
        <NavConfiguration items={data.configuration.filter(item => isAdmin || permissions.includes(configPermissionByURL[item.url]))} />
        <NavSecondary items={[
          ...(permissions.includes('system.roles.manage') || isAdmin ? [{ title: "Roles", url: "/settings/roles", icon: <UsersRoundIcon /> }] : []),
          ...(permissions.includes('system.state.view') || isAdmin ? [{ title: "System state", url: "/settings/state", icon: <ActivityIcon /> }] : []),
          data.navSecondary[1],
        ]} className="mt-auto" />
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
          title={expanded ? "Collapse navigation" : "Expand navigation"}
          className="absolute right-[-0.625rem] top-1/2 z-20 hidden h-11 w-5 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-sidebar-border bg-sidebar text-sidebar-foreground/55 transition-colors hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring md:flex"
        >
          <ChevronLeftIcon className={`size-3.5 transition-transform ${expanded ? "" : "rotate-180"}`} />
          <span className="sr-only">Toggle navigation</span>
        </button>
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={{ name: user.name, email: user.email, avatar: "" }} onLogout={onLogout} />
      </SidebarFooter>
    </Sidebar>
  )
}
