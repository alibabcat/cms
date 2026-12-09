import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  // Sign-in is OTP-on-phone only, so the bootstrap admin needs a phone number —
  // without one there is no way into the panel on a fresh database. Change it
  // here, or set the real number on the admin row once the site is up.
  const adminPhone = '09120000000'
  const admin = await prisma.user.upsert({
    where: { email: 'admin@kiavosh.local' },
    update: { phone: adminPhone, role: 'ADMIN' },
    create: {
      name: 'مدیر سایت',
      email: 'admin@kiavosh.local',
      phone: adminPhone,
      role: 'ADMIN',
    },
  })

  const settings = [
    { key: 'siteName', value: 'موسسه آموزشی کیاوش' },
    { key: 'siteTagline', value: 'مهندسی ذهن یک معامله‌گر برنده' },
    { key: 'phone', value: '۰۲۱ ۲۲۲۹ ۲۴۰۸' },
    { key: 'email', value: 'info@kiawosch.co' },
    { key: 'address', value: 'تهران، فرمانیه' },
    { key: 'instagram', value: 'https://instagram.com/kiavosh' },
    { key: 'telegram', value: 'https://t.me/kiavosh' },
    { key: 'logoUrl', value: '/uploads/kiawosch.png' },
    { key: 'zibalMerchant', value: 'zibal' },
  ]
  for (const s of settings) {
    await prisma.setting.upsert({ where: { key: s.key }, update: {}, create: s })
  }

  // Courses are not seeded: the catalogue is a static file shipped with the
  // client (apps/website/src/data/courses.json), not a table.

  const articles = [
    {
      title: 'حد ضرر بهینه در معاملات طلا؛ چرا ۲۰ پیپ؟',
      slug: 'optimal-stop-loss-gold',
      excerpt: 'حد ضرر درست، تفاوت بین یک تریدر حرفه‌ای و یک قمارباز است. در این مقاله منطق ۲۰ پیپ را بررسی می‌کنیم.',
      content: `<p>یکی از پرتکرارترین سوالات معامله‌گران طلا، محل صحیح حد ضرر است...</p><h2>چرا حد ضرر خیلی نزدیک خطرناک است؟</h2><p>نویز بازار در تایم‌فریم‌های پایین باعث استاپ خوردن‌های کاذب می‌شود...</p><h2>فرمول پیشنهادی کیاوش</h2><p>با تمرکز بر ATR و ساختار بازار، حد ضرر ۲۰ پیپی به همراه حجم مناسب...</p>`,
      tags: 'مدیریت ریسک,طلا',
      cover: '/uploads/article-stoploss.svg',
    },
    {
      title: 'روانشناسی ترس و طمع؛ دشمنان پنهان حساب شما',
      slug: 'fear-and-greed-psychology',
      excerpt: 'بیشتر ضررها نه از تحلیل اشتباه، بلکه از تصمیم‌گیری احساسی می‌آید. چطور ذهن خود را مهار کنیم؟',
      content: `<p>ترس از دست دادن و طمع سود بیشتر، دو احساس اصلی‌ای هستند که...</p><h2>نشانه‌های معامله احساسی</h2><p>ورود بدون چک‌لیست، جابه‌جایی حد ضرر، میانگین‌گیری از ضرر...</p><h2>راه‌حل عملی</h2><p>ژورنال‌نویسی، قوانین مکتوب و مرور هفتگی...</p>`,
      tags: 'روانشناسی',
      cover: '/uploads/article-psychology.svg',
    },
    {
      title: 'راهنمای شروع معامله‌گری در فارکس برای مبتدی‌ها',
      slug: 'forex-beginner-guide',
      excerpt: 'از انتخاب بروکر تا اولین معامله؛ نقشه راه کامل ورود به بازار فارکس.',
      content: `<p>ورود به بازار فارکس بدون نقشه راه، مثل رانندگی در مه است...</p><h2>قدم اول: آموزش</h2><p>قبل از هر چیز مفاهیم پایه را بیاموزید...</p><h2>قدم دوم: حساب دمو</h2><p>حداقل سه ماه در حساب دمو تمرین کنید...</p>`,
      tags: 'آموزش,مبتدی',
      cover: '/uploads/article-beginner.svg',
    },
    {
      title: 'مدیریت سرمایه؛ هنر زنده ماندن در بازار',
      slug: 'money-management-art',
      excerpt: 'معامله‌گران موفق اول به بقا فکر می‌کنند، بعد به سود. اصول مدیریت سرمایه را بیاموزید.',
      content: `<p>قانون طلایی: هیچ معامله‌ای نباید بیش از ۱ تا ۲ درصد حساب شما را به خطر بیندازد...</p><h2>حجم معامله چگونه محاسبه می‌شود؟</h2><p>...</p>`,
      tags: 'مدیریت سرمایه',
      cover: '/uploads/article-money.svg',
    },
    {
      title: 'حرکات سینوسی بازار و شکار نقاط بازگشتی',
      slug: 'sinusoidal-market-moves',
      excerpt: 'بازار مثل موج حرکت می‌کند. با خواندن چرخه‌های سینوسی، نقاط برگشت را پیدا کنید.',
      content: `<p>هر روند از مجموعه‌ای از امواج صعودی و اصلاحی تشکیل شده است...</p><h2>شناسایی پایان موج</h2><p>...</p>`,
      tags: 'تحلیل تکنیکال',
      cover: '/uploads/article-sinus.svg',
    },
    {
      title: 'چک‌لیست قبل از هر معامله؛ ۱۰ سوال حیاتی',
      slug: 'pre-trade-checklist',
      excerpt: 'قبل از کلیک روی دکمه خرید یا فروش، این ۱۰ سوال را از خودتان بپرسید.',
      content: `<ol><li>آیا سناریوی اصلی و جایگزین را نوشته‌ام؟</li><li>حد ضرر و حد سود من کجاست؟</li><li>...</li></ol>`,
      tags: 'انضباط,چک‌لیست',
      cover: '/uploads/article-checklist.svg',
    },
  ]

  for (const a of articles) {
    await prisma.article.upsert({ where: { slug: a.slug }, update: {}, create: a })
  }

  console.log('Seed done. Admin signs in with OTP on phone:', admin.phone)
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
