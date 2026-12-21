'use client'

import { useCallback, useState } from 'react'
import { forCourseLabel, saveChoice } from '@/components/instructors/labels.js'
import { isFull, unavailableLabel } from '@/components/instructors/SeatMeter.jsx'
import ChoiceConfirm from '@/components/instructors/ChoiceConfirm.jsx'
import { track } from '@/lib/track.js'

/**
 * «انتخاب این مدرس» on a profile: remembers the choice (shown again at checkout) and
 * shows «مدرس منتخب شما» (wireframe 05), from which the visitor continues to the course's
 * existing registration or goes back to the picker. No seat is taken here; the ERP takes
 * one when the deposit is confirmed.
 */
export default function ChooseInstructorButton({ course, instructor, label = 'انتخاب مدرس و ادامه ثبت‌نام' }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (!course) return null
  if (course.soldOut) {
    return <button type="button" className="btn btn-gold btn-matte" disabled>{course.closedLabel}</button>
  }
  // A full or closed class: the profile stays open to read, but it takes no registration (GM-16).
  if (isFull(instructor)) {
    return <button type="button" className="btn btn-gold btn-matte" disabled>{unavailableLabel(instructor)}</button>
  }
  function choose() {
    saveChoice({ courseId: String(course.id), courseTitle: course.title, slug: instructor.slug, name: instructor.name })
    track('instructor_choose', { courseId: String(course.id), instructor: instructor.slug })
    setOpen(true)
  }
  return (
    <>
      <button type="button" className="btn btn-gold btn-matte" onClick={choose}>
        <span className="ip-choose-text">{label}<small>{forCourseLabel(course)}</small></span>
      </button>
      {open && <ChoiceConfirm course={course} teacher={instructor} onClose={close} backHref={`/courses/${course.slug}#instructors:${instructor.slug}`} />}
    </>
  )
}
