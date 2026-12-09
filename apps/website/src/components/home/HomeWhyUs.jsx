import { FiCheck } from 'react-icons/fi'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'

const benefits = [
  'اساتید حرفه‌ای و فعال در بازار',
  'برنامه‌ریزی شخصی‌سازی‌شده برای هر دانشجو',
  'پشتیبانی آموزشی و منتورینگ در طول دوره',
  'برگزاری کارگاه‌های عملی',
  'سیستم ارزیابی مستمر عملکرد دانشجو',
]

export default function HomeWhyUs() {
  return (
    <section className="section section-alt why-us">
      <div className="container">
        <Reveal className="section-head">
          <h2>چرا موسسه کیاوش؟</h2>
          <div className="sub">مزیت‌های رقابتی ما برای موفقیت شما</div>
        </Reveal>
        <RevealGroup className="grid grid-2" style={{ alignItems: 'stretch' }}>
          <div className="card why-us-intro">
            <h3>کیاوش یک مسیر است، نه فقط یک آموزش</h3>
            <p>
              مؤسسه آموزشی کیاوش با تکیه بر سال‌ها تجربه در حوزه بازارهای مالی، با هدف
              آموزش اصولی و حرفه‌ای معامله‌گری در بازار فارکس تأسیس شده است.
            </p>
            <p>
              در کیاوش باور داریم موفقیت در ترید تنها با دانش درست، تمرین مستمر و همراهی با
              اساتید باتجربه امکان‌پذیر است.
            </p>
          </div>
          <ul className="card why-us-list">
            {benefits.map((b) => (
              <li key={b}><FiCheck /> <span>{b}</span></li>
            ))}
          </ul>
        </RevealGroup>
      </div>
    </section>
  )
}
