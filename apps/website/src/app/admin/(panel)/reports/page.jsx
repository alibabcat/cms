import { Suspense } from 'react'
import AdminReports from '@/admin/AdminReports.jsx'

export const metadata = { title: 'گزارش‌ها' }

export default function Page() {
  // AdminReports reads ?tab= through useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <AdminReports />
    </Suspense>
  )
}
