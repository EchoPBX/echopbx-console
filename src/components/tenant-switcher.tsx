import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CheckIcon, ChevronsUpDownIcon, Settings2Icon } from 'lucide-react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar'
import { platformRootLabel } from '@/lib/navigation'
import { useSession } from '@/lib/session'
import { useTenantChoices, type TenantChoice } from '@/lib/tenants'
import { hasUnsaved, setUnsaved } from '@/lib/unsaved'

export function SidebarMark() {
  return <img src="/brand/echopbx-mark.svg" alt="EchoPBX" className="size-8 shrink-0 object-contain brightness-0 invert" />
}

export function TenantSwitcher({ callActive }: { callActive: boolean }) {
  const { tenant, platformAdmin, selectTenant } = useSession()
  const { choices } = useTenantChoices()
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  const [pending, setPending] = useState<TenantChoice | null>(null)
  const switchable = platformAdmin || choices.length > 1

  const switchTo = (id: string) => {
    setOpenMobile(false)
    setUnsaved(false)
    navigate('/')
    void selectTenant(id)
  }
  const label = <>
    <SidebarMark />
    <span className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
      <span className="truncate font-medium">{tenant?.name ?? 'Choose a tenant'}</span>
      {tenant && <span className="truncate font-mono text-xs opacity-70">Tenant {tenant.number}</span>}
    </span>
  </>

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {!switchable ? (
          <div className="flex h-14 items-center gap-2 px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">{label}</div>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton size="lg" aria-label="Switch tenant">
                {label}
                <ChevronsUpDownIcon className="ml-auto group-data-[collapsible=icon]:hidden" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent side={isMobile ? 'bottom' : 'right'} align="start" className="min-w-60">
              <DropdownMenuLabel>Tenants</DropdownMenuLabel>
              {choices.map(choice => (
                <DropdownMenuItem key={choice.id} onSelect={() => { if (choice.id === tenant?.id) return; if (callActive || hasUnsaved()) setPending(choice); else switchTo(choice.id) }}>
                  <span className="min-w-0 flex-1 truncate">{choice.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{choice.number}</span>
                  {choice.id === tenant?.id && <CheckIcon />}
                </DropdownMenuItem>
              ))}
              {platformAdmin && <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { setOpenMobile(false); navigate('/platform/tenants') }}>
                  <Settings2Icon />{platformRootLabel}
                </DropdownMenuItem>
              </>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </SidebarMenuItem>
      <AlertDialog open={pending !== null} onOpenChange={open => { if (!open) setPending(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Switch to {pending?.name}?</AlertDialogTitle>
            <AlertDialogDescription>{callActive ? 'Switching tenant disconnects your registered lines, including the current call.' : 'Your unsaved changes on this page will be lost.'}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (pending) switchTo(pending.id) }}>{callActive ? 'End call and switch' : 'Discard and switch'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarMenu>
  )
}
