'use client'

import Link from 'next/link'
import { FiUser, FiX, FiColumns, FiArrowUp } from 'react-icons/fi'
import { CLASS_MODE_LABEL } from '@/components/instructors/labels.js'
import TeacherPhoto, { restingImage } from '@/components/instructors/TeacherPhoto.jsx'
import SeatMeter, { SHOW_OPEN_SEATS, isFull, unavailableLabel } from '@/components/instructors/SeatMeter.jsx'

/**
 * Up to three teachers side by side, from what the admin entered and nothing else:
 * no score, ranking or recommendation.
 *
 * Wide screens get a table. A phone gets a spec sheet instead: the teachers as a sticky
 * header row (photo, name, remove), then each criterion as a full-width label over that
 * row's values, one column per teacher, so nothing scrolls sideways.
 */
export default function InstructorCompare({ teachers, soldOut, onRemove, onChoose, courseSlug }) {
  const profile = (t) => `/instructors/${t.slug}${courseSlug ? `?course=${encodeURIComponent(courseSlug)}` : ''}`
  const rows = [
    ['تصویر', (t) => (
      <span className="ip-cmp-img">{restingImage(t) ? <TeacherPhoto teacher={t} alt={t.name} loading="lazy" /> : <FiUser />}</span>
    )],
    ['عنوان', (t) => t.title || '—'],
    ['سابقه بازار', (t) => t.marketExperience || '—'],
    ['سابقه تدریس', (t) => t.teachingExperience || '—'],
    ['سبک آموزش', (t) => ((t.styleTraits || []).length ? t.styleTraits.join('، ') : t.teachingStyle || '—')],
    ['زمان کلاس', (t) => t.scheduleText || '—'],
    ['نوع کلاس', (t) => CLASS_MODE_LABEL[t.classMode] || '—'],
    ['ظرفیت', (t) => (!t.seats ? '—' : SHOW_OPEN_SEATS || isFull(t) ? <SeatMeter seats={t.seats} compact /> : 'ثبت‌نام باز')],
    ['ویدئو', (t) => (t.introVideoUrl ? <Link href={`${profile(t)}#intro`}>مشاهده</Link> : '—')],
    ['پروفایل', (t) => <Link href={profile(t)}>جزئیات</Link>],
  ]

  // The photo is in the phone layout's header already.
  const sheetRows = rows.filter(([label]) => label !== 'تصویر')

  return (
    <div className="ip-compare" id="ip-compare">
      <div className="ip-compare-head">
        <h3><FiColumns aria-hidden="true" /> مقایسه مدرسین</h3>
        <span className="muted">حذف با ✕ · افزودن با دکمه مقایسه روی هر کارت</span>
      </div>
      <div className="ip-cmp-sheet" style={{ '--n': teachers.length }}>
        <div className="ip-cmp-sheet-head">
          {teachers.map((t) => (
            <div key={t.slug} className="ip-cmp-sheet-teacher">
              <button type="button" className="ip-cmp-sheet-remove" aria-label={`حذف ${t.name} از مقایسه`} onClick={() => onRemove(t.slug)}><FiX /></button>
              <span className="ip-cmp-img">{restingImage(t) ? <TeacherPhoto teacher={t} alt="" loading="lazy" /> : <FiUser />}</span>
              <strong>{t.name}</strong>
            </div>
          ))}
        </div>
        {sheetRows.map(([label, cell]) => (
          <div key={label} className="ip-cmp-sheet-row">
            <div className="ip-cmp-sheet-label">{label}</div>
            <div className="ip-cmp-sheet-cells">
              {teachers.map((t) => <div key={t.slug} className="ip-cmp-sheet-cell">{cell(t)}</div>)}
            </div>
          </div>
        ))}
        {!soldOut && (
          <div className="ip-cmp-sheet-cells ip-cmp-sheet-choose">
            {teachers.map((t) => (
              isFull(t)
                ? <button key={t.slug} type="button" className="btn btn-gold btn-matte btn-sm" disabled>{unavailableLabel(t)}</button>
                : <button key={t.slug} type="button" className="btn btn-gold btn-matte btn-sm" aria-label={`انتخاب ${t.name}`} onClick={() => onChoose(t)}>انتخاب</button>
            ))}
          </div>
        )}
      </div>

      <div className="table-wrap ip-cmp-table">
        <table>
          <thead>
            <tr>
              <th scope="col">معیار</th>
              {teachers.map((t) => (
                <th key={t.slug} scope="col">
                  <span className="ip-cmp-head">
                    {t.name}
                    <button type="button" aria-label={`حذف ${t.name} از مقایسه`} onClick={() => onRemove(t.slug)}><FiX /></button>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, cell]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {teachers.map((t) => <td key={t.slug}>{cell(t)}</td>)}
              </tr>
            ))}
            {!soldOut && (
              <tr>
                <th scope="row">انتخاب</th>
                {teachers.map((t) => (
                  <td key={t.slug}>
                    {isFull(t)
                      ? <button type="button" className="btn btn-gold btn-matte btn-sm" disabled>{unavailableLabel(t)}</button>
                      : <button type="button" className="btn btn-gold btn-matte btn-sm" onClick={() => onChoose(t)}>انتخاب {t.name}</button>}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <a href="#ip-cards" className="ip-back"><FiArrowUp aria-hidden="true" /> بازگشت به انتخاب مدرس</a>
    </div>
  )
}
