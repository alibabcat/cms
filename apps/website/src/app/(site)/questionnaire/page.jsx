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
export default async function QuestionnairePage({ searchParams }) {
  const { returnTo } = await searchParams
  return <QuestionnaireView returnTo={safeReturnTo(Array.isArray(returnTo) ? returnTo[0] : returnTo)} />
}
