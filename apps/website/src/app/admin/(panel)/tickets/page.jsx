import { notFound } from 'next/navigation'

// Support tickets are switched off for now (see apps/server/src/index.js). The admin
// view is kept in src/admin/AdminTickets.jsx; render it here again to bring it back.
export default function Page() {
  notFound()
}
