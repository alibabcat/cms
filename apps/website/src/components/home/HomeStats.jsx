import { Reveal, RevealGroup } from '@/components/Reveal.jsx'

const stats = [
  ['+۱۹۵۰', 'تحلیل موفق'],
  ['+۷۸۰', 'فارغ‌التحصیل'],
  ['+۷۴', 'دوره آموزشی'],
  ['+۱۷', 'رویداد برگزار شده'],
]

export default function HomeStats() {
  return (
    <section className="section section-alt">
      <div className="container">
        <Reveal className="section-head">
          <h2>به جامعه بزرگ ما بپیوندید</h2>
          <div className="sub">اعداد خود گویای موفقیت مسیر ما هستند</div>
        </Reveal>
        <RevealGroup className="stats" step={0.1}>
          {stats.map(([n, l]) => (
            <div key={l}>
              <div className="stat-num">{n}</div>
              <div className="stat-label">{l}</div>
            </div>
          ))}
        </RevealGroup>
      </div>
    </section>
  )
}
