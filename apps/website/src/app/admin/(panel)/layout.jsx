import AdminShell from '@/components/AdminShell.jsx'

export const metadata = {
  title: { default: 'پنل مدیریت', template: '%s | پنل مدیریت کیاوش' },
  robots: { index: false, follow: false },
}

export default function AdminPanelLayout({ children }) {
  return <AdminShell>{children}</AdminShell>
}
