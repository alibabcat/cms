'use client'

import { useState } from 'react'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'

/**
 * A URL field with an upload button beside it, for the instructor and student forms.
 * `kind`: 'image' (5 MB), 'video' (mp4/webm) or 'captions' (.vtt); the last two are
 * checked by content on the server. Pasting a hosted URL works as well as uploading.
 * `preview={false}` leaves out the image or video under the field (compact list rows).
 */
export default function MediaField({ label, value, onChange, kind = 'image', hint, preview = true }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const accept = kind === 'image' ? 'image/*' : kind === 'video' ? 'video/mp4,video/webm,.mp4,.webm' : '.vtt,text/vtt'

  async function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const res = kind === 'image' ? await api.upload(file) : await api.uploadMedia(file)
      onChange(res.url)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="field">
      {label && <label>{label}</label>}
      <div className="row" style={{ gap: 8, alignItems: 'stretch' }}>
        <Input value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder="آدرس فایل یا بارگذاری" dir="ltr" style={{ flex: 1 }} />
        <label className="btn btn-outline btn-sm" style={{ cursor: busy ? 'wait' : 'pointer', whiteSpace: 'nowrap', margin: 0 }}>
          {busy ? 'در حال بارگذاری...' : 'بارگذاری'}
          <input type="file" accept={accept} onChange={pick} disabled={busy} hidden />
        </label>
      </div>
      {hint && <small className="muted" style={{ fontSize: 12 }}>{hint}</small>}
      {error && <small style={{ color: 'var(--danger, #e5484d)', fontSize: 12 }}>{error}</small>}
      {preview && value && kind === 'image' && (
        <img src={value} alt="" style={{ marginTop: 8, borderRadius: 8, maxHeight: 110, border: '1px solid var(--border)' }} />
      )}
      {preview && value && kind === 'video' && (
        <video src={value} controls preload="metadata" style={{ marginTop: 8, borderRadius: 8, maxHeight: 160, maxWidth: '100%' }} />
      )}
    </div>
  )
}
