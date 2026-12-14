'use client'

import { useEffect, useState } from 'react'
import { readChoice } from '@/components/instructors/labels.js'
import { trackOnce } from '@/lib/track.js'
import '@/components/instructors/instructors.css'

/**
 * At checkout: the teacher picked on the course page. It goes with the order, but reserves
 * nothing: the ERP gives the seat only once the deposit is confirmed, and the choice can
 * still change until then.
 * Also the funnel's «ورود به فرم ثبت‌نام» step, recorded with the teacher when there is one.
 */
export default function ChosenInstructorNote({ courseId, slug }) {
  const [choice, setChoice] = useState(null)
  useEffect(() => {
    const c = readChoice()
    const match = c && String(c.courseId) === String(courseId) && (!slug || c.slug === slug) ? c : null
    setChoice(match)
    const instructor = slug || match?.slug
    if (instructor) trackOnce(`checkout:${courseId}`, 'checkout_view', { courseId: String(courseId), instructor })
  }, [courseId, slug])
  if (!choice) return null
  return (
    <div className="inst-chosen-note">
      مدرس منتخب شما: <strong>{choice.name}</strong> — انتخاب انجام شد؛ ثبت‌نام هنوز قطعی نیست.{' '}
      <a href={`/instructors/${choice.slug}`}>پروفایل مدرس</a>
    </div>
  )
}
