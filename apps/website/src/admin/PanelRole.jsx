'use client'

import { createContext, useContext } from 'react'

// The signed-in panel account, provided by AdminShell from /auth/me (server lib/roles.js):
// `{ role, permissions }`, the permissions being the /admin sections it may open plus
// 'publish'. Hides what the server would refuse anyway.
export const PanelRoleContext = createContext(null)

export function usePanelRole() {
  const { role = null, permissions = [] } = useContext(PanelRoleContext) || {}
  return {
    role,
    permissions,
    isAdmin: role === 'ADMIN',
    canPublish: permissions.includes('publish'),
    can: (key) => permissions.includes(key),
  }
}
