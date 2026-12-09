'use client'

import Link from 'next/link'
import { FiUser, FiX } from 'react-icons/fi'
import { CLASS_MODE_LABEL, cardImage } from '@/components/instructors/labels.js'

/**
 * Up to three teachers side by side, from what the admin entered and nothing else:
 * no score, ranking or recommendation.
 */
export default function InstructorCompare({ teachers, soldOut, onRemove, onChoose }) {
  const rows = [
    ['تصویر', (t) => (
      <span className="ip-cmp-img">{cardImage(t) ? <img src={cardImage(t)} alt={t.name} loading="lazy" /> : <FiUser />}</span>
    )],
    ['عنوان', (t) => t.title || '—'],
    ['سابقه بازار', (t) => t.marketExperience || '—'],
    ['سابقه تدریس', (t) => t.teachingExperience || '—'],
    ['سبک آموزش', (t) => ((t.styleTraits || []).length ? t.styleTraits.join('، ') : t.teachingStyle || '—')],
    ['زمان کلاس', (t) => t.scheduleText || '—'],
    ['نوع کلاس', (t) => CLASS_MODE_LABEL[t.classMode] || '—'],
    ['پروفایل و ویدئو', (t) => <Link href={`/instructors/${t.slug}`}>مشاهده</Link>],
  ]

  return (
    <div className="ip-compare">
      <div className="table-wrap">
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
                    <button type="button" className="btn btn-gold btn-matte btn-sm" onClick={() => onChoose(t)}>انتخاب {t.name}</button>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
