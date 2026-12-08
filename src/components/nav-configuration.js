import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Link, useLocation } from "react-router";
import { SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, } from "@/components/ui/sidebar";
export function NavConfiguration({ items, }) {
    const { pathname } = useLocation();
    return (_jsxs(SidebarGroup, { children: [_jsx(SidebarGroupLabel, { children: "Configuration" }), _jsx(SidebarMenu, { children: items.map((item) => (_jsx(SidebarMenuItem, { children: _jsx(SidebarMenuButton, { asChild: true, isActive: pathname === item.url, tooltip: item.title, children: _jsxs(Link, { to: item.url, children: [item.icon, _jsx("span", { children: item.title })] }) }) }, item.title))) })] }));
}
