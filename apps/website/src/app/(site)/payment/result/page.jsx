import { Suspense } from 'react'
import PaymentResultView from '@/components/PaymentResultView.jsx'

export const metadata = {
  title: 'نتیجه پرداخت',
  robots: { index: false, follow: false },
}

export default function PaymentResultPage() {
  return (
    <Suspense fallback={<div className="loading">در حال بارگذاری...</div>}>
      <PaymentResultView />
    </Suspense>
  )
}
