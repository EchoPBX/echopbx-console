import type { ExtensionItem } from '@/types'

/** The web phone can only use extensions whose softphone is on. The gateway answers 404 for the others. */
export function hasSoftphone(extension: Pick<ExtensionItem, 'softphoneEnabled'>) {
  return extension.softphoneEnabled !== false
}
