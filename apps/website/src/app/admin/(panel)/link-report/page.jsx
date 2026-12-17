import { redirect } from 'next/navigation'

// Merged into /admin/reports; kept so old bookmarks still land.
export default function Page() {
  redirect('/admin/reports?tab=links')
}
