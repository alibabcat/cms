import { pageMetadata } from '@/lib/seo.js'
import { safeReturnTo } from '@/lib/webinar-return.js'
import QuestionnaireView from '@/components/QuestionnaireView.jsx'

export const metadata = pageMetadata({
  title: 'پرسشنامه ارزیابی معامله‌گری',
  description:
    'با پاسخ به ۲۰ سؤال کوتاه، سطح دانش، هدف و آمادگی خود را برای شروع مسیر آموزش معامله‌گری بسنجید.',
  path: '/questionnaire',
})

// `returnTo` comes from a public webinar on the class site, which asks for the
// questionnaire before letting a visitor in. It is checked here, on the server,
// against WEBINAR_RETURN_ORIGINS; anything else gets no return button.
//
// With it come the visitor's `name` and `phone` from the class site's own
// sign-in (the phone proven by SMS there), so the last step is filled in for
// them. The phone stays as given: the class site finds the questionnaire by it.
// Not tied to an allowed returnTo: filling in a form someone can see and
// correct is harmless, and anyone may type any phone there anyway.
export default async function QuestionnairePage({ searchParams }) {
  const { returnTo, name, phone } = await searchParams
  const first = (v) => (Array.isArray(v) ? v[0] : v)
  return <QuestionnaireView returnTo={safeReturnTo(first(returnTo))} prefill={webinarPrefill(first(name), first(phone))} />
}

/** Name and 09… phone from a webinar link; null when there is neither. */
function webinarPrefill(rawName, rawPhone) {
  const name = typeof rawName === 'string' ? rawName.trim().slice(0, 160) : ''
  const phone = typeof rawPhone === 'string' && /^09\d{9}$/.test(rawPhone.trim()) ? rawPhone.trim() : ''
  return name || phone ? { name, phone } : null
}
