import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AudioLinesIcon, HeadphonesIcon, LayoutDashboardIcon, WorkflowIcon, PanelsTopLeftIcon, Settings2Icon, UsersRoundIcon, ChevronLeftIcon, } from "lucide-react";
import { NavMain } from "@/components/nav-main";
import { NavConfiguration } from "@/components/nav-configuration";
import { NavSecondary } from "@/components/nav-secondary";
import { NavUser } from "@/components/nav-user";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar, } from "@/components/ui/sidebar";
const data = {
    user: { name: "Mario", email: "Local development", avatar: "" },
    navMain: [
        { title: "Call desk", url: "/", icon: _jsx(LayoutDashboardIcon, {}), isActive: true },
        { title: "Call history", url: "/history", icon: _jsx(AudioLinesIcon, {}) },
    ],
    configuration: [
        { title: "Users", url: "/users", icon: _jsx(UsersRoundIcon, {}) },
        { title: "Extensions", url: "/extensions", icon: _jsx(PanelsTopLeftIcon, {}) },
        { title: "Dialplan", url: "/dialplan", icon: _jsx(WorkflowIcon, {}) },
    ],
    navSecondary: [
        { title: "System settings", url: "/settings", icon: _jsx(Settings2Icon, {}) },
        { title: "Help & support", url: "/#help", icon: _jsx(HeadphonesIcon, {}) },
    ],
};
export function AppSidebar({ onLogout, ...props }) {
    const { toggleSidebar, state } = useSidebar();
    const expanded = state === "expanded";
    return (_jsxs(Sidebar, { variant: "inset", collapsible: "icon", ...props, children: [_jsx(SidebarHeader, { children: _jsxs("div", { className: "flex h-14 w-full items-center justify-start px-2 group-data-[collapsible=icon]:h-[4.5rem] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0", children: [_jsx("img", { src: "/brand/echopbx-symbol.svg", alt: "EchoPBX", className: "h-10 w-[112px] object-contain object-left brightness-0 invert group-data-[collapsible=icon]:hidden" }), _jsx("img", { src: "/brand/echopbx-mark.svg", alt: "", className: "hidden size-8 object-contain brightness-0 invert group-data-[collapsible=icon]:block" })] }) }), _jsxs(SidebarContent, { className: "relative", children: [_jsx(NavMain, { items: data.navMain }), _jsx(NavConfiguration, { items: data.configuration }), _jsx(NavSecondary, { items: data.navSecondary, className: "mt-auto" }), _jsxs("button", { type: "button", onClick: toggleSidebar, "aria-label": expanded ? "Collapse navigation" : "Expand navigation", title: expanded ? "Collapse navigation" : "Expand navigation", className: "absolute right-[-0.625rem] top-1/2 z-20 hidden h-11 w-5 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-sidebar-border bg-sidebar text-sidebar-foreground/55 transition-colors hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring md:flex", children: [_jsx(ChevronLeftIcon, { className: `size-3.5 transition-transform ${expanded ? "" : "rotate-180"}` }), _jsx("span", { className: "sr-only", children: "Toggle navigation" })] })] }), _jsxs(SidebarFooter, { children: [_jsxs("div", { className: "mb-2 flex items-center gap-2 px-2 text-[10px] font-semibold tracking-[0.16em] text-sidebar-foreground/55 group-data-[collapsible=icon]:hidden", children: [_jsx("span", { className: "size-2 rounded-full bg-signal-amber" }), " LOCAL"] }), _jsx(NavUser, { user: data.user, onLogout: onLogout })] })] }));
}
