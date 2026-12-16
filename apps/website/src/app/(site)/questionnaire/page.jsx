import { pageMetadata } from '@/lib/seo.js'
import QuestionnaireView from '@/components/QuestionnaireView.jsx'

export const metadata = pageMetadata({
  title: 'پرسشنامه ارزیابی معامله‌گری',
  description:
    'با پاسخ به ۲۰ سؤال کوتاه، سطح دانش، هدف و آمادگی خود را برای شروع مسیر آموزش معامله‌گری بسنجید.',
  path: '/questionnaire',
})

export default function QuestionnairePage() {
  return <QuestionnaireView />
}
