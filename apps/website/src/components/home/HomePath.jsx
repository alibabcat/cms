import { Reveal } from '@/components/Reveal.jsx'

const steps = [
  { tag: 'قدم اول: ساخت فونداسیون', title: 'آموزش مقدمات و آشنایی با بازار', text: 'بدون نیاز به هیچ دانش قبلی، با زبان بازار، مفاهیم کلیدی و اصول اولیه مدیریت ریسک آشنا می‌شوید.' },
  { tag: 'قدم دوم: ورود به دنیای استراتژی', title: 'استراتژی برنز و معامله بر اساس اعداد', text: 'در این مرحله با مفهوم کلیدی «برآیند نیروها» و «اعداد استاد کیاوش» آشنا می‌شوید.' },
  { tag: 'قدم سوم: انضباط و دقت', title: 'استراتژی نقره‌ای و تکمیل چک‌لیست', text: 'موفقیت در معامله‌گری حاصل انضباط است؛ با استراتژی نقره‌ای یک چک‌لیست دقیق دریافت می‌کنید.' },
  { tag: 'قدم چهارم: شکار نقاط بازگشتی', title: 'استراتژی طلایی و حرکات سینوسی', text: 'در این سطح پیشرفته، با حرکات سینوسی بازار و الگوهای بازگشتی آشنا می‌شوید.' },
  { tag: 'قدم نهایی: تسلط کامل', title: 'استراتژی دایموند و سناریونویسی', text: 'اینجا اوج مهارت یک معامله‌گر است؛ با استراتژی دایموند حرکت بعدی بازار را پیش‌بینی می‌کنید.' },
]

/** The learning path as one connected timeline: a line runs through the step badges. */
export default function HomePath() {
  return (
    <section className="section">
      <div className="container">
        <Reveal className="section-head">
          <h2>مسیر جامع آموزشی شما</h2>
          <div className="sub">یک مسیر پله‌ای و اثبات‌شده برای تبدیل شدن به معامله‌گر حرفه‌ای</div>
        </Reveal>
        <Reveal as="ol" className="card path-timeline">
          {steps.map((s, i) => (
            <li className="path-item" key={s.title}>
              <span className="path-tag">{s.tag}</span>
              <span className="path-badge" aria-hidden="true">{(i + 1).toLocaleString('fa-IR')}</span>
              <h3 className="path-title">{s.title}</h3>
              <p className="path-text">{s.text}</p>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  )
}
