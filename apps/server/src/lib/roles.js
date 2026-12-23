// Who may do what in /admin (AD-15).
//
//  - ADMIN is the panel's owner (the .env account) and may do everything, including
//    what no permission grants: panel users, staff accounts, the activity log, settings
//    and API tokens.
//  - EDITOR and ANALYST are the older password accounts (routes/staff.js), each with a
//    fixed set of permissions below.
//  - Anyone else is a «کاربر پنل»: a person picked from the KiaWosch SSO (routes/
//    panel-users.js) who signs in through the SSO and may open the sections the admin
//    ticked, the `permissions` column of their row. Their role stays USER: they may
//    also be a student who buys courses.

/** Every permission an admin can tick, in the panel's order. The key is the page's path under /admin. */
export const PERMISSIONS = [
  { key: 'dashboard', label: 'داشبورد' },
  { key: 'articles', label: 'مقالات' },
  { key: 'orders', label: 'سفارش‌ها' },
  { key: 'checkout-errors', label: 'خطاهای پرداخت' },
  { key: 'messages', label: 'پیام‌ها' },
  { key: 'notifications', label: 'اطلاعیه‌ها' },
  { key: 'instructors', label: 'مدرسین' },
  { key: 'students', label: 'دانشجویان' },
  { key: 'publish', label: 'تأیید و انتشار مدرسین، دانشجویان، ویدئوها و نظرات' },
  { key: 'page-report', label: 'بازدید صفحات و کمپین‌ها' },
  { key: 'links', label: 'لینک‌های کوتاه' },
  { key: 'link-report', label: 'گزارش لینک‌های کوتاه' },
  { key: 'questionnaires', label: 'پرسشنامه‌ها' },
  { key: 'leads', label: 'لیدهای داغ' },
  { key: 'lead-scoring', label: 'تنظیمات امتیاز لید و محاسبهٔ دوبارهٔ پرسشنامه‌ها' },
  { key: 'users', label: 'کاربران سایت' },
  { key: 'coupons', label: 'کدهای تخفیف' },
  { key: 'schedule', label: 'رویدادهای پیش‌رو' },
]
export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key)

export const STAFF_ROLES = ['EDITOR', 'ANALYST']
export const PANEL_ROLES = ['ADMIN', ...STAFF_ROLES]

export const ROLE_LABEL = { ADMIN: 'مدیر', EDITOR: 'ویراستار محتوا', ANALYST: 'تحلیلگر' }

const ROLE_PERMISSIONS = {
  ADMIN: PERMISSION_KEYS,
  // Content work, as drafts: publishing stays with the admin.
  EDITOR: ['instructors', 'students'],
  // The reports and their exports.
  ANALYST: ['page-report', 'links', 'link-report'],
}

/** Whether this role signs in to /admin with a password (or the .env credentials). */
export const isPanelRole = (role) => PANEL_ROLES.includes(role)

/** Only known keys, once each, in the catalogue's order. */
export function cleanPermissions(list) {
  const wanted = new Set(Array.isArray(list) ? list.map(String) : [])
  return PERMISSION_KEYS.filter((k) => wanted.has(k))
}

/**
 * What this account may do in the panel, from its row alone. A panel user's ticked
 * permissions count only when the row is linked to the SSO, which they sign in through.
 * middleware/auth.js narrows it further by how this session was made.
 */
export function permissionsOf(user) {
  if (!user) return []
  if (ROLE_PERMISSIONS[user.role]) return ROLE_PERMISSIONS[user.role]
  return user.ssoId ? cleanPermissions(user.permissions) : []
}
