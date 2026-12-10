'use client'

import { FiPlus, FiTrash2 } from 'react-icons/fi'
import MediaField from '@/admin/MediaField.jsx'

// Must match QUALITIES in apps/server/src/lib/instructors.js.
export const QUALITIES = ['2160p', '1440p', '1080p', '720p', '480p', '360p', '240p']

/**
 * Other resolutions of one video, for the player's «کیفیت» menu: rows of quality and
 * file. The main video field stays the default; these are offered beside it. Rows left
 * without a file are dropped when saved.
 */
export default function VideoSourcesField({ value, onChange, label = 'کیفیت‌های دیگر این ویدئو' }) {
  const rows = Array.isArray(value) ? value : []
  const used = new Set(rows.map((r) => r.quality))
  const update = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const add = () => onChange([...rows, { quality: QUALITIES.find((q) => !used.has(q)) || '720p', url: '' }])

  return (
    <div className="field">
      <label>{label}</label>
      {rows.length === 0 && (
        <small className="muted" style={{ display: 'block', fontSize: 12, marginBottom: 8 }}>
          برای نمایش انتخاب کیفیت در پخش‌کننده، نسخه‌های دیگر همین ویدئو (مثلاً ۷۲۰p و ۴۸۰p) را اضافه کنید.
        </small>
      )}
      {rows.map((row, i) => (
        <div key={i} className="row" style={{ gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
          <select
            value={row.quality}
            onChange={(e) => update(i, { quality: e.target.value })}
            className="btn btn-outline btn-sm"
            aria-label="کیفیت"
            dir="ltr"
            style={{ width: 96, flexShrink: 0 }}
          >
            {QUALITIES.map((q) => (
              <option key={q} value={q} disabled={q !== row.quality && used.has(q)}>{q}</option>
            ))}
          </select>
          <div style={{ flex: 1, minWidth: 0 }}>
            <MediaField kind="video" value={row.url} onChange={(url) => update(i, { url })} preview={false} />
          </div>
          <button type="button" className="btn btn-danger btn-sm" aria-label={`حذف ${row.quality}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <FiTrash2 />
          </button>
        </div>
      ))}
      {rows.length < QUALITIES.length && (
        <button type="button" className="btn btn-outline btn-sm" onClick={add}>
          <FiPlus /> افزودن کیفیت
        </button>
      )}
    </div>
  )
}
