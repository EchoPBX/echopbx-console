// The permissions a role can grant, with their words. Every one the gateway offers needs an entry here.
export const permissionGroups = [
  { title: 'Calls', items: [{ key: 'calls.register_extension', label: 'Connect the web phone', help: 'Connect an assigned line in the browser.' }, { key: 'calls.make_call', label: 'Place calls', help: 'Start outbound calls from the Call desk.' }, { key: 'calls.history.view', label: 'View call history', help: 'See recent and past calls.' }] },
  { title: 'Users', items: [{ key: 'users.manage', label: 'Manage users', help: 'View user accounts, assign roles, and assign extensions.' }] },
  { title: 'Extensions', items: [{ key: 'extensions.manage', label: 'Manage extensions', help: 'Create, view, update, and provision extensions.' }] },
  { title: 'Call flows', items: [{ key: 'dialplans.manage', label: 'Manage call flows', help: 'View and manage what happens when someone calls.' }] },
  { title: 'Queues', items: [{ key: 'queues.manage', label: 'Manage queues', help: 'Create call queues and choose who may answer them.' }] },
  { title: 'System', items: [{ key: 'trunks.manage', label: 'Manage outside lines', help: 'Set up gateways and SIP carriers.' }, { key: 'system.roles.manage', label: 'Manage roles', help: 'Create roles and choose their permissions.' }] },
]
