'use client'

import { useEffect, useState } from 'react'
import { readChoice } from '@/components/instructors/labels.js'
import '@/components/instructors/instructors.css'

/**
 * At checkout: the teacher picked on the course page, as a reminder. It is not part of
 * the order and reserves nothing; the choice can still change until registration.
 */
export default function ChosenInstructorNote({ courseId, slug }) {
  const [choice, setChoice] = useState(null)
  useEffect(() => {
    const c = readChoice()
    if (c && String(c.courseId) === String(courseId) && (!slug || c.slug === slug)) setChoice(c)
  }, [courseId, slug])
  if (!choice) return null
  return (
    <div className="inst-chosen-note">
      مدرس منتخب شما: <strong>{choice.name}</strong> — انتخاب انجام شد؛ ثبت‌نام هنوز قطعی نیست.{' '}
      <a href={`/instructors/${choice.slug}`}>پروفایل مدرس</a>
    </div>
  )
}
