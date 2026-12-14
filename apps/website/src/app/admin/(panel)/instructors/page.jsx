import AdminInstructors from '@/admin/AdminInstructors.jsx'

export const metadata = { title: 'مدرسین' }

// Teachers come from the ERP on each visit.
export const dynamic = 'force-dynamic'

export default function Page() {
  return <AdminInstructors />
}
