'use client'

import { useEffect } from 'react'
import { captureAttribution } from '@/lib/attribution.js'

/** Remembers the UTM campaign a visitor arrived with, for the forms they fill later. */
export default function AttributionCapture() {
  useEffect(() => {
    captureAttribution()
  }, [])
  return null
}
