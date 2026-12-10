// Who may do what in /admin (AD-15). ADMIN is the panel's owner (the .env account) and
// may do everything. Staff accounts are created by an admin (routes/staff.js):
//   EDITOR  edits instructors, students, videos and reviews, but cannot approve or
//           publish them, and sees no orders, users, settings or exports;
//   ANALYST reads the «الان وقتشه» report and exports it, and changes nothing.

export const STAFF_ROLES = ['EDITOR', 'ANALYST']
export const PANEL_ROLES = ['ADMIN', ...STAFF_ROLES]

export const ROLE_LABEL = { ADMIN: 'مدیر', EDITOR: 'ویراستار محتوا', ANALYST: 'تحلیلگر' }

/** Whether this role signs in to /admin at all. */
export const isPanelRole = (role) => PANEL_ROLES.includes(role)

/** Content work: instructors, students, videos, reviews (drafts only for an editor). */
export const canEditContent = (role) => role === 'ADMIN' || role === 'EDITOR'

/** Approving and publishing, and anything outside content. */
export const canPublish = (role) => role === 'ADMIN'

/** The analytics report and its export. */
export const canReadAnalytics = (role) => role === 'ADMIN' || role === 'ANALYST'
