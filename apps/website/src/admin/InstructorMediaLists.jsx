'use client'

import { FiPlus, FiTrash2, FiArrowUp, FiArrowDown } from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import MediaField from '@/admin/MediaField.jsx'
import VideoSourcesField from '@/admin/VideoSourcesField.jsx'

// The profile's «نمونه تدریس و گالری تصاویر» (wireframe 03): teaching-sample videos and
// photos, edited as lists. Rows left without a file are dropped when saved
// (lib/instructors.js on the server).

function move(list, i, by) {
  const j = i + by
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

function RowTools({ list, i, onChange, what }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      <button type="button" className="btn btn-outline btn-sm" aria-label="بالاتر" disabled={i === 0} onClick={() => onChange(move(list, i, -1))}><FiArrowUp /></button>
      <button type="button" className="btn btn-outline btn-sm" aria-label="پایین‌تر" disabled={i === list.length - 1} onClick={() => onChange(move(list, i, 1))}><FiArrowDown /></button>
      <button type="button" className="btn btn-danger btn-sm" onClick={() => onChange(list.filter((_, j) => j !== i))}><FiTrash2 /> حذف {what}</button>
    </div>
  )
}

export function TeachingSamplesField({ value, onChange }) {
  const list = Array.isArray(value) ? value : []
  const update = (i, patch) => onChange(list.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div className="field">
      <label>نمونه تدریس (ویدئو)</label>
      {list.map((s, i) => (
        <div key={i} className="card" style={{ padding: 14, marginBottom: 10, background: 'var(--bg-2)' }}>
          <div className="row-between" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 13.5 }}>نمونه {(i + 1).toLocaleString('fa-IR')}</strong>
            <RowTools list={list} i={i} onChange={onChange} what="نمونه" />
          </div>
          <div className="field">
            <label>عنوان</label>
            <Input value={s.title || ''} onChange={(e) => update(i, { title: e.target.value })} placeholder="مثلاً: بخشی از جلسه مدیریت ریسک" />
          </div>
          <MediaField label="ویدئو *" kind="video" value={s.videoUrl} onChange={(v) => update(i, { videoUrl: v })} />
          <MediaField label="کاور (۱۶:۹)" value={s.coverUrl} onChange={(v) => update(i, { coverUrl: v })} />
          <VideoSourcesField value={s.sources} onChange={(sources) => update(i, { sources })} />
        </div>
      ))}
      <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange([...list, { title: '', videoUrl: '', coverUrl: '', sources: [] }])}>
        <FiPlus /> افزودن نمونه تدریس
      </button>
    </div>
  )
}

export function GalleryField({ value, onChange }) {
  const list = Array.isArray(value) ? value : []
  const update = (i, patch) => onChange(list.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div className="field">
      <label>گالری تصاویر</label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
        {list.map((g, i) => (
          <div key={i} className="card" style={{ padding: 12, background: 'var(--bg-2)' }}>
            <MediaField label={`تصویر ${(i + 1).toLocaleString('fa-IR')}`} value={g.url} onChange={(v) => update(i, { url: v })} />
            <div className="field">
              <label>توضیح تصویر</label>
              <Input value={g.caption || ''} onChange={(e) => update(i, { caption: e.target.value })} placeholder="مثلاً: کلاس حضوری، پاییز ۱۴۰۴" />
            </div>
            <RowTools list={list} i={i} onChange={onChange} what="" />
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 10 }} onClick={() => onChange([...list, { url: '', caption: '' }])}>
        <FiPlus /> افزودن تصویر
      </button>
      <small className="muted" style={{ display: 'block', fontSize: 12, marginTop: 6 }}>
        فقط تصاویر واقعی همین مدرس و کلاس‌هایش؛ توضیح هر تصویر به‌عنوان متن جایگزین هم استفاده می‌شود.
      </small>
    </div>
  )
}
