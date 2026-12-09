'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { DateObject } from 'react-multi-date-picker'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import { formatEventDate } from '@/lib/events.js'

const WEEK = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] // Saturday first, as in Iran
const WEEK_LONG = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']

/** 'YYYY-MM-DD' of a local Date. */
function isoOf(date) {
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

/** The Gregorian 'YYYY-MM-DD' as a Jalali DateObject. Noon keeps it off the day's edges. */
function jalaliOf(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new DateObject({ date: new Date(y, m - 1, d, 12), calendar: persian, locale: persian_fa })
}

function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  return isoOf(new Date(y, m - 1, d + n, 12))
}

/** Today in Iran, whatever the visitor's zone. */
function tehranToday() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const get = (type) => parts.find((p) => p.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

// A Jalali month as one number, so months compare and step by ±1.
const monthKey = (j) => j.year * 12 + (j.month.number - 1)

/** Noon, Tehran: the date never slides to a neighbouring day. */
const fullDate = (iso) => formatEventDate(`${iso}T12:00:00+03:30`)

/**
 * The consultation day of a pre-registration, on a Jalali month grid.
 *
 * `days` are the open days the server lists ({ date: 'YYYY-MM-DD', full }), `until` the
 * last day before the course starts. A listed day is pickable unless full; an unlisted
 * day between the first listed one and `until` is closed (a holiday: the API does not
 * name them); days before today or after `until` are greyed out.
 *
 * Every day is a focusable button (roving tabindex); a day that cannot be picked is
 * `aria-disabled`, so the arrow keys still walk across it.
 */
export default function ConsultationCalendar({ days, until, value, onChange }) {
  const today = useMemo(() => tehranToday(), [])
  const listed = useMemo(() => new Map(days.map((d) => [d.date, d])), [days])
  const dates = [...listed.keys()].sort()
  const first = dates[0] || today
  const last = until || dates[dates.length - 1] || first

  const minMonth = monthKey(jalaliOf(first))
  const maxMonth = Math.max(minMonth, monthKey(jalaliOf(last)))

  // Opens on the picked day's month, else the first day still open.
  const [month, setMonth] = useState(() => {
    const open = dates.find((iso) => !listed.get(iso).full && iso >= today)
    return monthKey(jalaliOf(value || open || first))
  })
  const [focusDate, setFocusDate] = useState(value || '')
  const moveFocus = useRef(false)
  const buttons = useRef(new Map())

  const year = Math.floor(month / 12)
  const monthNumber = (month % 12) + 1
  const start = new DateObject({ calendar: persian, locale: persian_fa, year, month: monthNumber, day: 1 })
  const length = start.month.length
  const title = start.format('MMMM YYYY')

  // The month's days as ISO dates, padded at the front to Saturday.
  const cells = []
  for (let i = 0; i < start.weekDay.index; i++) cells.push(null)
  const firstIso = isoOf(start.toDate())
  for (let d = 0; d < length; d++) cells.push(addDays(firstIso, d))
  while (cells.length % 7) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))

  function stateOf(iso) {
    if (iso < today) return 'past'
    const day = listed.get(iso)
    if (day) return day.full ? 'full' : 'pick'
    if (iso < first || iso > last) return 'past'
    return 'closed'
  }

  // The one day in the tab order: the focused one, else the picked one, else the first open one.
  const monthDays = cells.filter(Boolean)
  const tabDate =
    (monthDays.includes(focusDate) && focusDate) ||
    (monthDays.includes(value) && value) ||
    monthDays.find((iso) => stateOf(iso) === 'pick') ||
    monthDays[0]

  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    buttons.current.get(focusDate)?.focus()
  }, [focusDate, month])

  function go(step) {
    setMonth((m) => Math.min(maxMonth, Math.max(minMonth, m + step)))
  }

  function onKeyDown(event, iso) {
    // RTL: the left arrow is the next day.
    const step = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    let target
    if (step) target = addDays(iso, step)
    else if (event.key === 'Home') target = monthDays[0]
    else if (event.key === 'End') target = monthDays[monthDays.length - 1]
    if (!target) return
    event.preventDefault()
    const key = monthKey(jalaliOf(target))
    if (key < minMonth || key > maxMonth) return
    if (key !== month) setMonth(key)
    moveFocus.current = true
    setFocusDate(target)
  }

  const untilLabel = until ? jalaliOf(addDays(until, 1)).format('D MMMM YYYY') : ''

  return (
    <div className="consult-cal">
      <div className="consult-cal-head">
        <button type="button" className="consult-cal-nav" onClick={() => go(1)} disabled={month >= maxMonth} aria-label="ماه بعد" title="ماه بعد">
          ›
        </button>
        <b aria-live="polite">{title}</b>
        <button type="button" className="consult-cal-nav" onClick={() => go(-1)} disabled={month <= minMonth} aria-label="ماه قبل" title="ماه قبل">
          ‹
        </button>
      </div>

      <div role="grid" aria-label={`روز جلسه مشاوره، ${title}`} className="consult-cal-grid">
        <div role="row" className="consult-cal-week">
          {WEEK.map((w, i) => (
            <span key={w} role="columnheader" aria-label={WEEK_LONG[i]} className="consult-cal-wd">
              {w}
            </span>
          ))}
        </div>
        {weeks.map((week, i) => (
          <div role="row" key={i} className="consult-cal-week">
            {week.map((iso, j) =>
              iso ? (
                <span role="gridcell" key={iso} aria-selected={value === iso}>
                  <DayButton
                    iso={iso}
                    state={stateOf(iso)}
                    today={iso === today}
                    picked={value === iso}
                    tabbable={iso === tabDate}
                    onPick={() => {
                      setFocusDate(iso)
                      onChange(iso)
                    }}
                    onKeyDown={(e) => onKeyDown(e, iso)}
                    onFocus={() => setFocusDate(iso)}
                    register={(el) => (el ? buttons.current.set(iso, el) : buttons.current.delete(iso))}
                  />
                </span>
              ) : (
                <span role="gridcell" key={`pad-${j}`} />
              ),
            )}
          </div>
        ))}
      </div>

      <div className="consult-cal-legend" aria-hidden="true">
        <span><i className="is-picked" />انتخاب شما</span>
        <span><i className="is-pick" />قابل انتخاب</span>
        <span><i className="is-full" />ظرفیت پر</span>
        <span><i className="is-closed" />تعطیل</span>
      </div>

      <div className={value ? 'consult-cal-picked' : 'consult-cal-picked is-empty'} aria-live="polite">
        {value ? (
          <span>روز انتخابی: <b>{fullDate(value)}</b></span>
        ) : (
          <span>یک روز را از تقویم انتخاب کنید.</span>
        )}
      </div>

      {until && (
        <p className="consult-cal-note">
          روزها تا پیش از شروع دوره (<b>{untilLabel}</b>) باز است. ساعت دقیق جلسه را کارشناس هماهنگ می‌کند و با پیامک می‌فرستد.
        </p>
      )}
    </div>
  )
}

const STATE_LABEL = { full: 'ظرفیت پر', closed: 'تعطیل', past: 'غیرقابل انتخاب' }

function DayButton({ iso, state, today, picked, tabbable, onPick, onKeyDown, onFocus, register }) {
  const pickable = state === 'pick'
  const className = ['consult-cal-day', `is-${state}`, today && 'is-today', picked && 'is-selected'].filter(Boolean).join(' ')
  const label = [fullDate(iso), today && 'امروز', !pickable && STATE_LABEL[state]].filter(Boolean).join('، ')
  return (
    <button
      ref={register}
      type="button"
      className={className}
      aria-label={label}
      aria-disabled={!pickable || undefined}
      tabIndex={tabbable ? 0 : -1}
      onClick={() => pickable && onPick()}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
    >
      {jalaliOf(iso).format('D')}
    </button>
  )
}
