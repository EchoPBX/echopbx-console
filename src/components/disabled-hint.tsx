import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** Says why a control is disabled. The wrapper takes hover and focus, which a disabled button cannot. */
export function DisabledHint({ reason, className = '', children }: { reason: string; className?: string; children: React.ReactNode }) {
  if (!reason) return <>{children}</>
  return <Tooltip>
    <TooltipTrigger asChild><span tabIndex={0} role="group" aria-label={reason} className={`inline-flex rounded-4xl outline-none focus-visible:ring-3 focus-visible:ring-ring/30 ${className}`}>{children}</span></TooltipTrigger>
    <TooltipContent>{reason}</TooltipContent>
  </Tooltip>
}
