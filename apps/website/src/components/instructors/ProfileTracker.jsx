'use client'

import { useEffect } from 'react'
import { trackOnce } from '@/lib/track.js'

/** «بازدید پروفایل مدرس» (BI-03), once per page view; nothing in a panel preview. */
export default function ProfileTracker({ instructor, courseId, preview = false }) {
  useEffect(() => {
    if (preview) return
    trackOnce(`profile:${instructor}`, 'profile_view', { instructor, ...(courseId ? { courseId: String(courseId) } : {}) })
  }, [instructor, courseId, preview])
  return null
}
