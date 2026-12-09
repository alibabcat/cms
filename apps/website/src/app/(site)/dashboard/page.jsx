import UserDashboardView from '@/components/UserDashboardView.jsx'

export const metadata = {
  title: 'پنل دانشجویی',
  robots: { index: false, follow: false },
}

export default function DashboardPage() {
  return <UserDashboardView />
}
