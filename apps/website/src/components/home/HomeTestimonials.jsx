import { Reveal, RevealGroup } from '@/components/Reveal.jsx'

const testimonials = [
  { name: 'امیر ح.', text: 'بعد از دو سال ضرر مداوم، با استراتژی‌های کیاوش بالاخره سیستم معاملاتی مشخصی پیدا کردم. چک‌لیست نقره‌ای واقعاً معامله‌هایم را منظم کرد.' },
  { name: 'سارا م.', text: 'بخش روانشناسی دوره برای من از خود تحلیل مهم‌تر بود؛ یاد گرفتم قبل از بازار، ذهنم را مدیریت کنم. پشتیبانی تیم هم عالی بود.' },
  { name: 'محمد ر.', text: 'کارگاه‌های عملی و بررسی معاملات توسط استاد، سریع‌ترین مسیر پیشرفتم بود. حد ضرر ۲۰ پیپی طلا دقیقا همان چیزی بود که لازم داشتم.' },
]

export default function HomeTestimonials() {
  return (
    <section className="section section-alt">
      <div className="container">
        <Reveal className="section-head">
          <h2>نظرات دانشجویان</h2>
        </Reveal>
        <RevealGroup className="grid grid-3">
          {testimonials.map((t) => (
            <div className="card" key={t.name}>
              <p style={{ fontSize: 14 }}>«{t.text}»</p>
              <div className="mt-2" style={{ color: 'var(--green)', fontWeight: 800, fontSize: 14 }}>{t.name}</div>
            </div>
          ))}
        </RevealGroup>
      </div>
    </section>
  )
}
