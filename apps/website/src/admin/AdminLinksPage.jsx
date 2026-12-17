'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import LinksPageSettings from '@/admin/LinksPageSettings.jsx'

// /admin/links-page «صفحه لینک‌ها»: the public links page at /<address> (e.g. /kia-links).
// Its one stored value, `linksPage`, is a setting (server routes/settings.js), so like the
// other settings it is the admin's alone; the form itself is LinksPageSettings.

export default function AdminLinksPage() {
  const [value, setValue] = useState(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState({ text: '', type: '' })

  useEffect(() => {
    api
      .get('/settings/admin/all')
      .then((all) => setValue(all.linksPage || ''))
      .catch((err) => setMsg({ text: err.message, type: 'error' }))
  }, [])

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setMsg({ text: '', type: '' })
    try {
      // The server answers with every setting as stored: the page cleaned (address lower-cased, empty rows dropped).
      const all = await api.put('/settings', { linksPage: value })
      setValue(all.linksPage || '')
      setMsg({ text: 'صفحه لینک‌ها ذخیره شد.', type: 'ok' })
    } catch (err) {
      setMsg({ text: err.message, type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>صفحه لینک‌ها</h2>
      </div>
      {msg.text && <div className={`alert ${msg.type === 'ok' ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
      {value !== null && <LinksPageSettings value={value} onChange={setValue} onSubmit={save} saving={saving} />}
    </>
  )
}
