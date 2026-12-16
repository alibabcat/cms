import { pageMetadata } from '@/lib/seo.js'
import ContactView from '@/components/ContactView.jsx'

export const metadata = pageMetadata({
  title: 'تماس با ما',
  description:
    'راه‌های ارتباط با موسسه آموزشی کیاوش و درخواست مشاوره رایگان دوره‌ها',
  path: '/contact',
})

export default function ContactPage() {
  return <ContactView />
}
