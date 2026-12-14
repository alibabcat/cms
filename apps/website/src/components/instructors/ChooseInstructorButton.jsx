'use client'

import { saveChoice } from '@/components/instructors/labels.js'
import { isFull, unavailableLabel } from '@/components/instructors/SeatMeter.jsx'

/**
 * «انتخاب این مدرس» on a profile: remembers the choice (shown again at checkout)
 * and continues to the course's existing registration. No seat is taken here; the ERP
 * takes one when the deposit is confirmed.
 */
export default function ChooseInstructorButton({ course, instructor, label = 'انتخاب این مدرس و ادامه ثبت‌نام' }) {
  if (!course) return null
  if (course.soldOut) {
    return <button type="button" className="btn btn-gold btn-matte" disabled>{course.closedLabel}</button>
  }
  // A full or closed class: the profile stays open to read, but it takes no registration (GM-16).
  if (isFull(instructor)) {
    return <button type="button" className="btn btn-gold btn-matte" disabled>{unavailableLabel(instructor)}</button>
  }
  const href = `${course.buyUrl}${course.buyUrl.includes('?') ? '&' : '?'}instructor=${encodeURIComponent(instructor.slug)}`
  return (
    <a
      href={href}
      className="btn btn-gold btn-matte"
      onClick={() => saveChoice({ courseId: String(course.id), courseTitle: course.title, slug: instructor.slug, name: instructor.name })}
    >
      {label}
    </a>
  )
}
