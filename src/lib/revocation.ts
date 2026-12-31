// The gateway rotates SIP passwords and disconnects phones when a member loses
// either of these, or their assignment to an extension.
const phonePermissions = ['calls.register_extension', 'calls.make_call']

export function losesPhonePermission(before: string[], after: string[]) {
  return phonePermissions.some(permission => before.includes(permission) && !after.includes(permission))
}

/** Owner and admin always hold the phone permissions; any other role may not. */
export function roleChangeNeedsConfirmation(role: string, assignedExtensions: number) {
  return assignedExtensions > 0 && !['owner', 'admin'].includes(role.toLowerCase())
}

export const removalWarning = 'The SIP passwords on their extensions change and their phones disconnect, including other users’ phones on shared extensions. External phones on those extensions need a new password.'
