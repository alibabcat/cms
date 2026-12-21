import { FiLock, FiUsers } from 'react-icons/fi'

const fa = (n) => Number(n || 0).toLocaleString('fa-IR')

/**
 * Off for now: an open class shows no «… صندلی خالی از …» count or bar. A full or closed
 * class still says so. Set to true to show the count again.
 */
export const SHOW_OPEN_SEATS = false

/**
 * A teacher's class capacity, from the ERP (`seats`: capacity, taken, remaining, full,
 * closed). Real numbers only — never a made-up «only a few left» (GM-19): the bar fills
 * with the confirmed registrations, and a full class says so with the reason (CM-06,
 * GM-16). `closed`: staff closed registration for this teacher; seats are not shown then,
 * since they are not on offer. Nothing for a mentor or when the ERP sent no seats.
 */
export default function SeatMeter({ seats, compact = false }) {
  if (!seats || !(seats.capacity > 0)) return null
  const filled = Math.min(100, Math.round((seats.taken / seats.capacity) * 100))
  if (seats.closed && !seats.full) {
    return (
      <div className={`ip-seats is-full is-closed${compact ? ' is-compact' : ''}`} role="status">
        <span className="ip-seats-label"><FiLock /> ثبت‌نام این مدرس فعلاً بسته است</span>
        {!compact && <span className="ip-seats-note">پروفایل و ویدئوها را می‌توانید ببینید؛ برای ثبت‌نام مدرس دیگری انتخاب کنید.</span>}
      </div>
    )
  }
  if (seats.full) {
    return (
      <div className={`ip-seats is-full${compact ? ' is-compact' : ''}`} role="status">
        <span className="ip-seats-label"><FiLock /> ظرفیت این کلاس تکمیل شده است</span>
        {!compact && <span className="ip-seats-note">پروفایل و ویدئوها را می‌توانید ببینید؛ برای ثبت‌نام مدرس دیگری انتخاب کنید.</span>}
        <span className="ip-seats-bar" aria-hidden="true"><span style={{ width: '100%' }} /></span>
      </div>
    )
  }
  if (!SHOW_OPEN_SEATS) return null
  return (
    <div className={`ip-seats${compact ? ' is-compact' : ''}`}>
      <span className="ip-seats-label">
        <FiUsers /> {fa(seats.remaining)} صندلی خالی از {fa(seats.capacity)}
      </span>
      <span
        className="ip-seats-bar"
        role="meter"
        aria-label="ظرفیت تکمیل‌شده"
        aria-valuemin={0}
        aria-valuemax={seats.capacity}
        aria-valuenow={seats.taken}
        aria-valuetext={`${fa(seats.taken)} ثبت‌نام قطعی از ${fa(seats.capacity)}`}
      >
        <span style={{ width: `${filled}%` }} />
      </span>
    </div>
  )
}

/** Whether a teacher's class on this course takes no registration now: full, or closed by staff. */
export const isFull = (t) => t?.seats?.full === true || t?.seats?.closed === true

/** The word a disabled choice shows: «ظرفیت تکمیل» for a full class, «ثبت‌نام بسته» for a closed one. */
export const unavailableLabel = (t) => (t?.seats?.full ? 'ظرفیت تکمیل' : 'ثبت‌نام بسته')
