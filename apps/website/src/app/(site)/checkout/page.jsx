import { Suspense } from 'react'
import CheckoutView from '@/components/CheckoutView.jsx'
import { getAllEvents } from '@/lib/courses.js'

export const metadata = {
  title: 'تکمیل ثبت‌نام و پرداخت',
  robots: { index: false, follow: false },
}

export default async function CheckoutPage() {
  // The ERP's gatherings: the view picks the one ?event= names.
  const events = await getAllEvents()
  // CheckoutView reads ?event= / ?course= via useSearchParams, which needs a Suspense
  // boundary so the rest of the page can still be prerendered.
  return (
    <Suspense fallback={<div className="loading">در حال بارگذاری...</div>}>
      <CheckoutView events={events} />
    </Suspense>
  )
}
