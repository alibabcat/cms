import { FiMic, FiUsers, FiCoffee, FiCompass } from 'react-icons/fi'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'

const goals = [
  { icon: FiMic, title: 'ارتباط مستقیم با استاد', text: 'شنیدن صحبت‌های استاد کیاوش از نزدیک و آشنایی بیشتر با دیدگاه او.' },
  { icon: FiUsers, title: 'آشنایی با افراد هم‌مسیر', text: 'گفت‌وگو با کسانی که دغدغه‌ها و تجربه‌های مشابهی در ترید و بازارهای مالی دارند.' },
  { icon: FiCoffee, title: 'تجربه فضایی متفاوت', text: 'فاصله‌گرفتن موقت از چارت و تحلیل و حضور در یک جمع دوستانه و تعاملی.' },
  { icon: FiCompass, title: 'آشنایی نزدیک‌تر با کیاوش', text: 'تجربه محیط، رویکرد و فضای ارتباطی مؤسسه از نزدیک.' },
]

/** "What is a gathering" — sits under the CTA band on the home page. */
export default function HomeGatheringIntro() {
  return (
    <section className="section">
      <div className="container">
        <Reveal className="section-head">
          <h2>دورهمی کیاوش چیست؟</h2>
          <div className="sub">
            گردهمایی افرادی که به دنیای معامله‌گری علاقه‌مندند یا در این مسیر قدم گذاشته‌اند؛
            فراتر از یک جلسه آموزشی
          </div>
        </Reveal>
        <RevealGroup className="grid feature-grid cols-4">
          {goals.map((g) => (
            <div className="card feature-card" key={g.title}>
              <div className="icon"><g.icon /></div>
              <h3>{g.title}</h3>
              <p>{g.text}</p>
            </div>
          ))}
        </RevealGroup>
      </div>
    </section>
  )
}
