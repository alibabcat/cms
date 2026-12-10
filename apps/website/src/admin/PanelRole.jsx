'use client'

import { createContext, useContext } from 'react'

// The signed-in panel account's role, provided by AdminShell (server lib/roles.js):
// 'ADMIN', 'EDITOR' or 'ANALYST'. Hides what the server would refuse anyway.
export const PanelRoleContext = createContext(null)

export function usePanelRole() {
  const role = useContext(PanelRoleContext)
  return {
    role,
    isAdmin: role === 'ADMIN',
    canPublish: role === 'ADMIN',
  }
}
