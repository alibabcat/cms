'use client'

import { useEffect, useState } from 'react'
import { FiColumns, FiCheck } from 'react-icons/fi'
import { COMPARE_MAX, compareKey, readList, writeList } from '@/components/instructors/labels.js'
import { track } from '@/lib/track.js'

const fa = (n) => Number(n).toLocaleString('fa-IR')

/**
 * Adds this teacher to the course's compare list from their profile (MP-18): the same
 * list the course page's picker shows, so the comparison is waiting back there.
 */
export default function AddToCompareButton({ courseId, slug, className = 'btn btn-outline' }) {
  const key = compareKey(courseId)
  const [list, setList] = useState([])
  const [notice, setNotice] = useState('')
  useEffect(() => setList(readList(key)), [key])
  const added = list.includes(slug)

  function toggle() {
    setNotice('')
    let next
    if (added) next = list.filter((s) => s !== slug)
    else if (list.length >= COMPARE_MAX) {
      setNotice(`حداکثر ${fa(COMPARE_MAX)} مدرس در مقایسه؛ برای افزودن، یکی را در صفحه دوره حذف کنید.`)
      return
    } else {
      next = [...list, slug]
      track('compare_add', { courseId: String(courseId), instructor: slug })
      setNotice('به مقایسه اضافه شد؛ مقایسه در بخش انتخاب مدرس صفحه دوره نمایش داده می‌شود.')
    }
    setList(next)
    writeList(key, next)
  }

  return (
    <>
      <button type="button" className={className} aria-pressed={added} onClick={toggle}>
        {added ? <FiCheck /> : <FiColumns />} {added ? 'در مقایسه' : 'افزودن به مقایسه'}
      </button>
      {notice && <p className="pf-notice" role="status">{notice}</p>}
    </>
  )
}
