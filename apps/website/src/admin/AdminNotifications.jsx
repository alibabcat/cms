'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { FiSend, FiBell, FiUsers, FiCheckCircle } from 'react-icons/fi'
import EventSmsPanel from './EventSmsPanel.jsx'

export default function AdminNotifications() {
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [category, setCategory] = useState('general')
  const [target, setTarget] = useState('students')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState('')

  async function send(e) {
    e.preventDefault()
    if (!title.trim() || !message.trim()) return
    setSending(true)
    setResult('')
    try {
      const endpoint = target === 'students' ? '/notifications/broadcast/students' : '/notifications/broadcast/all'
      const res = await api.post(endpoint, { title, message, category })
      setResult(`اطلاعیه با موفقیت به ${res.sent} کاربر ارسال شد.`)
      setTitle('')
      setMessage('')
    } catch (err) {
      setResult(err.message || 'خطا در ارسال اطلاعیه')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <h2 style={{ fontSize: 24, fontWeight: 900, marginBottom: 20 }}>
        <FiBell style={{ verticalAlign: -2 }} /> ارسال اطلاعیه
      </h2>

      {result && (
        <div className="alert alert-ok" style={{ marginBottom: 20 }}>
          <FiCheckCircle style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
          {result}
        </div>
      )}

      <form onSubmit={send} className="card" style={{ padding: 24, maxWidth: 640 }}>
        <div className="field">
          <label>گیرندگان</label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="students">شرکت‌کنندگان (خریداران)</SelectItem>
              <SelectItem value="all">همه کاربران</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="field">
          <label>دسته‌بندی</label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="general">عمومی</SelectItem>
              <SelectItem value="class_schedule">زمان‌بندی کلاس</SelectItem>
              <SelectItem value="webinar">وبینار</SelectItem>
              <SelectItem value="update">اطلاعیه دورهمی</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="field">
          <label>عنوان اطلاعیه *</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان" required />
        </div>

        <div className="field">
          <label>متن اطلاعیه *</label>
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="متن اطلاعیه..."
            style={{ minHeight: 120 }}
            required
          />
        </div>

        <button className="btn btn-gold" disabled={sending}>
          <FiSend /> {sending ? 'در حال ارسال...' : 'ارسال اطلاعیه'}
        </button>
      </form>

      <EventSmsPanel />
    </>
  )
}
