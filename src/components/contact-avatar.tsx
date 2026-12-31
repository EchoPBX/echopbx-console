import { Avatar, AvatarFallback } from '@/components/ui/avatar'

const tints = ['bg-connected/15 text-connected', 'bg-signal-amber/25 text-missed', 'bg-sky-100 text-sky-800', 'bg-rose-100 text-rose-800', 'bg-violet-100 text-violet-800']

/** Initials on a colour that stays the same for the same person. */
export function ContactAvatar({ name, className = '' }: { name: string; className?: string }) {
  const initials = /\p{L}/u.test(name) ? name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase() : '#'
  const tint = tints[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % tints.length]
  return <Avatar aria-hidden="true" className={`size-10 ${className}`}><AvatarFallback className={`font-semibold ${tint}`}>{initials}</AvatarFallback></Avatar>
}
