'use client'

import { useEffect, useState } from 'react'
import DatePicker, { DateObject } from 'react-multi-date-picker'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import 'react-multi-date-picker/styles/layouts/mobile.css'

const MOBILE_QUERY = '(max-width: 640px)'

/**
 * Jalali (شمسی) date field: shows `۱۳۷۵/۰۱/۰۱` and opens a Persian calendar
 * (Persian month and weekday names, Persian digits, week starting Saturday).
 * `value`/`onChange` are plain strings in that same format, so callers don't
 * need to know react-multi-date-picker exists.
 *
 * - An empty field must reach the picker as `null`. An empty STRING is parsed
 *   as "today", which silently filled the birth date with today's date the
 *   moment the calendar opened.
 * - With no value the calendar opens on `startYear` instead of the current
 *   month (this is a birth-date field), and dates after `maxDate` (default:
 *   today) are disabled. The month and the year in the header are clickable
 *   and switch to month/year grids, so nobody pages back decade by decade.
 * - On phones it opens as the library's bottom sheet with تایید/انصراف.
 * - `portal`: the calendar is drawn on <body>, above the site's modals (z-index 9999),
 *   for a field inside a scrolling box that would otherwise cut it off.
 */
export function JalaliDateInput({
  value,
  onChange,
  className,
  required,
  placeholder = '۱۳۷۵/۰۱/۰۱',
  startYear = 1370,
  maxDate,
  portal = false,
  ...props
}) {
  // Decided after mount: the layout depends on the screen, which the
  // prerendered HTML cannot know.
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const sync = () => setMobile(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  return (
    <DatePicker
      value={value || null}
      onChange={(dateObject) => onChange(dateObject?.isValid ? dateObject.format('YYYY/MM/DD') : '')}
      calendar={persian}
      locale={persian_fa}
      format="YYYY/MM/DD"
      onOpenPickNewDate={false}
      currentDate={value ? undefined : new DateObject({ calendar: persian, locale: persian_fa, year: startYear, month: 1, day: 1 })}
      maxDate={maxDate ?? new DateObject({ calendar: persian, locale: persian_fa })}
      className={cn('jalali-picker', mobile && 'rmdp-mobile')}
      mobileLabels={{ OK: 'تایید', CANCEL: 'انصراف' }}
      calendarPosition={mobile ? 'bottom-center' : 'bottom-right'}
      fixMainPosition
      {...(portal ? { portal: true, zIndex: 10000 } : {})}
      containerClassName="w-full"
      render={(inputValue, openCalendar) => (
        <Input
          value={inputValue}
          onClick={openCalendar}
          onFocus={openCalendar}
          readOnly
          dir="ltr"
          inputMode="none"
          placeholder={placeholder}
          className={cn('text-end cursor-pointer', className)}
          required={required}
          {...props}
        />
      )}
    >
      <div className="jalali-picker-hint">برای انتخاب سال یا ماه، روی آن در بالای تقویم بزنید</div>
    </DatePicker>
  )
}
