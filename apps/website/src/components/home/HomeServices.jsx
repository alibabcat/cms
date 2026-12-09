import {
  FiTrendingUp,
  FiBarChart2,
  FiActivity,
  FiDollarSign,
  FiUsers,
  FiHeadphones,
} from 'react-icons/fi'

import { Reveal, RevealGroup } from '@/components/Reveal.jsx'

const services = [
  { icon: FiTrendingUp, title: 'آموزش فارکس', text: 'دوره‌های جامع از مبتدی تا پیشرفته برای تسلط کامل بر بازار فارکس.' },
  { icon: FiBarChart2, title: 'تحلیل تکنیکال', text: 'یادگیری الگوها، اندیکاتورها و استراتژی‌های پیشرفته تحلیل نمودار.' },
  { icon: FiActivity, title: 'روانشناسی معامله‌گری', text: 'کنترل احساسات، غلبه بر ترس و طمع و ساخت یک ذهنیت برنده.' },
  { icon: FiDollarSign, title: 'مدیریت سرمایه', text: 'حفظ و رشد سرمایه با یادگیری اصول مدیریت ریسک و حجم معاملات.' },
  { icon: FiUsers, title: 'کارگاه‌های عملی', text: 'تمرین استراتژی‌ها در کنار اساتید و در شرایط واقعی بازار.' },
  { icon: FiHeadphones, title: 'پشتیبانی و منتورینگ', text: 'شما هرگز تنها نیستید؛ پشتیبانی کامل در طول مسیر آموزشی.' },
]

export default function HomeServices() {
  return (
    <section className="section">
      <div className="container">
        <Reveal className="section-head">
          <h2>خدمات ما</h2>
          <div className="sub">مسیر خود را برای حرفه‌ای شدن انتخاب کنید</div>
        </Reveal>
        <RevealGroup className="grid feature-grid cols-3">
          {services.map((s) => (
            <div className="card feature-card" key={s.title}>
              <div className="icon"><s.icon /></div>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          ))}
        </RevealGroup>
      </div>
    </section>
  )
}
