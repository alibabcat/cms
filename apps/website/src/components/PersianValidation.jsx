'use client'

import { useEffect } from 'react'

/**
 * The browser's own form-validation bubbles speak the browser's language —
 * "Please fill out this field." on an otherwise all-Persian site. This swaps
 * every native message for a Persian one, site-wide, without touching each
 * form: `invalid` fires (capture phase) before the bubble is shown, and the
 * next keystroke or change clears the custom message so the field re-checks.
 *
 * Long forms (checkout) do their own validation with `noValidate` and never
 * reach this; it covers the short ones that still lean on `required`.
 */
function messageFor(el) {
  const v = el.validity
  if (v.valueMissing) {
    return el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio'
      ? 'لطفاً یک گزینه را انتخاب کنید'
      : 'لطفاً این فیلد را تکمیل کنید'
  }
  if (v.typeMismatch) {
    if (el.type === 'email') return 'ایمیل وارد شده معتبر نیست'
    if (el.type === 'url') return 'آدرس وارد شده معتبر نیست'
    return 'مقدار وارد شده معتبر نیست'
  }
  if (v.tooShort) return `حداقل ${el.minLength.toLocaleString('fa-IR')} کاراکتر وارد کنید`
  if (v.tooLong) return `حداکثر ${el.maxLength.toLocaleString('fa-IR')} کاراکتر مجاز است`
  if (v.patternMismatch) return el.title || 'قالب مقدار وارد شده درست نیست'
  if (v.rangeUnderflow) return `مقدار باید حداقل ${el.min} باشد`
  if (v.rangeOverflow) return `مقدار باید حداکثر ${el.max} باشد`
  if (v.badInput || v.stepMismatch) return 'مقدار وارد شده معتبر نیست'
  return ''
}

export default function PersianValidation() {
  useEffect(() => {
    const onInvalid = (e) => {
      const el = e.target
      if (!el?.setCustomValidity) return
      el.setCustomValidity('')
      const msg = messageFor(el)
      if (msg) el.setCustomValidity(msg)
    }
    const reset = (e) => e.target?.setCustomValidity?.('')
    document.addEventListener('invalid', onInvalid, true)
    document.addEventListener('input', reset, true)
    document.addEventListener('change', reset, true)
    return () => {
      document.removeEventListener('invalid', onInvalid, true)
      document.removeEventListener('input', reset, true)
      document.removeEventListener('change', reset, true)
    }
  }, [])
  return null
}
