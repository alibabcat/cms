'use client'

import { useEffect } from 'react'
import { FiCalendar, FiUser, FiX } from 'react-icons/fi'
import { cardImage } from '@/components/instructors/labels.js'
import SeatMeter from '@/components/instructors/SeatMeter.jsx'
import '@/components/instructors/instructors.css'

/** The course's registration with the chosen teacher passed along. */
export const registerUrl = (course, teacher) =>
  `${course.buyUrl}${course.buyUrl.includes('?') ? '&' : '?'}instructor=${encodeURIComponent(teacher.slug)}`

/**
 * «مدرس منتخب شما» (wireframe 05): the choice is made but not final. Shown after
 * «انتخاب این مدرس» on the course page's picker and on a teacher's profile, before the
 * course's existing registration. It books nothing: the ERP takes the seat once the
 * deposit is confirmed.
 *
 * `backHref`: where «بازگشت و انتخاب مدرس دیگر» goes (the picker, from a profile).
 * Without it, the button only closes this card, for the picker that is right behind it.
 */
export default function ChoiceConfirm({ course, teacher, onClose, backHref }) {
  // Closes on Escape, like any dialog.
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const image = teacher.poseUrl || cardImage(teacher)
  return (
    <div className="ip-confirm-backdrop" role="dialog" aria-modal="true" aria-labelledby="ip-confirm-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ip-confirm">
        <button type="button" className="ip-confirm-close" aria-label="بستن" onClick={onClose}><FiX /></button>
        <h3 id="ip-confirm-title">مدرس منتخب شما</h3>
        <div className="ip-confirm-card">
          {/* eslint-disable-next-line @next/next/no-img-element -- ERP images through /erp-media */}
          <span className="ip-confirm-img">{image ? <img src={image} alt="" /> : <FiUser />}</span>
          <strong>{teacher.name}</strong>
          <span className="muted">{course.title}</span>
          {teacher.scheduleText && <span className="muted"><FiCalendar /> {teacher.scheduleText}</span>}
          <SeatMeter seats={teacher.seats} compact />
          <span className="ip-pending">در انتظار تکمیل ثبت‌نام</span>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>انتخاب انجام شد؛ ثبت‌نام هنوز قطعی نیست و تا پیش از تکمیل آن می‌توانید مدرس دیگری انتخاب کنید.</p>
        <div className="ip-confirm-actions">
          {backHref
            ? <a href={backHref} className="btn btn-outline">بازگشت و انتخاب مدرس دیگر</a>
            : <button type="button" className="btn btn-outline" onClick={onClose}>بازگشت و انتخاب مدرس دیگر</button>}
          <a href={registerUrl(course, teacher)} className="btn btn-gold btn-matte">ادامه فرایند ثبت‌نام</a>
        </div>
        <ol className="ip-steps" aria-label="مراحل بعدی">
          <li>ورود با شماره موبایل و تأیید هویت</li>
          <li>ثبت‌نام و پرداخت بیعانه</li>
          <li>تأیید قطعی ثبت‌نام و رزرو صندلی کلاس</li>
        </ol>
      </div>
    </div>
  )
}
