import { Suspense } from 'react'
import LoginView from '@/components/LoginView.jsx'

export const metadata = {
  title: 'ورود و عضویت',
  robots: { index: false, follow: false },
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="loading">در حال بارگذاری...</div>}>
      <LoginView />
    </Suspense>
  )
}
