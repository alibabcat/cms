'use client'

import { useEffect, useRef, useState } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import { api, AUTH_EVENT } from '@/lib/api.js'
import { getAttribution } from '@/lib/attribution.js'
import questions from '@/data/questionnaire.json'
import { Input } from '@/components/ui/input'
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiArrowRight,
  FiAward,
  FiCheck,
  FiCheckCircle,
  FiClipboard,
  FiInfo,
  FiLoader,
  FiRefreshCw,
  FiUserCheck,
  FiX,
  FiXCircle,
} from 'react-icons/fi'

const DRAFT_KEY = 'questionnaire:draft:v1'
// The last finished report, so a refresh of the result page does not lose it.
const RESULT_KEY = 'questionnaire:result:v1'
// The webinar (class site) this visit came from, kept across a refresh or a
// sign-in round trip so the result page can still send the visitor back. Only
// ever written from the page's checked `returnTo` (lib/webinar-return.js).
const RETURN_KEY = 'questionnaire:return:v1'
const RETURN_TTL_MS = 24 * 60 * 60_000
const QUESTION_COUNT = questions.length

const SECTION_LABELS = {
  profile: 'شناخت شما',
  education: 'دانش معامله‌گری',
  sales: 'آمادگی شروع',
}

const fa = (n) => Number(n || 0).toLocaleString('fa-IR')
const toLatinDigits = (v) =>
  String(v || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))

function normalizePhone(value) {
  let p = toLatinDigits(value).replace(/[^\d]/g, '')
  if (p.startsWith('00989')) p = '09' + p.slice(5)
  else if (p.startsWith('989')) p = '09' + p.slice(3)
  else if (p.startsWith('9') && p.length === 10) p = '0' + p
  return p
}

function FieldError({ message }) {
  if (!message) return null
  return <span className="field-error" role="alert">{message}</span>
}

function answerIsSet(question, answers) {
  const value = answers[String(question.id)]
  return question.type === 'multi' ? Array.isArray(value) && value.length > 0 : Number.isInteger(value)
}

function compactOptionClass(question) {
  const compact = question.options.every((option) => option.length <= 38 && option.trim().split(/\s+/).length <= 6)
  if (!compact) return ''
  return question.options.every((option) => option.length <= 18) ? ' is-compact is-tiny' : ' is-compact'
}

function band(score) {
  if (score >= 70) return 'قوی'
  if (score >= 40) return 'متوسط'
  return 'نیازمند تقویت'
}

const TONE = {
  good: { Icon: FiCheckCircle, label: 'نقطه قوت' },
  warn: { Icon: FiAlertTriangle, label: 'نیاز به توجه' },
  info: { Icon: FiInfo, label: 'پیشنهاد' },
}

/** Horizontal bars, one per skill area, 0–100. A single series: one hue, no legend. */
function SkillChart({ dimensions }) {
  const [hover, setHover] = useState(null)
  return (
    <div className="qr-chart" role="img" aria-label={dimensions.map((d) => `${d.label}: ${d.score} از ۱۰۰`).join('، ')}>
      {dimensions.map((d) => (
        <div
          key={d.key}
          className={`qr-bar-row${hover === d.key ? ' is-hover' : ''}`}
          onMouseEnter={() => setHover(d.key)}
          onMouseLeave={() => setHover(null)}
          onFocus={() => setHover(d.key)}
          onBlur={() => setHover(null)}
          tabIndex={0}
        >
          <span className="qr-bar-label">{d.label}</span>
          <span className="qr-bar-track">
            <span className="qr-bar-fill" style={{ width: `${Math.max(d.score, 1.5)}%` }} />
            {hover === d.key && (
              <span className="qr-tooltip" role="tooltip">
                <strong>{d.label}</strong>
                <span>{fa(d.score)} از ۱۰۰ · {band(d.score)}</span>
              </span>
            )}
          </span>
          <span className="qr-bar-value">{fa(d.score)}٪</span>
        </div>
      ))}
      <div className="qr-axis" aria-hidden="true">
        <span />
        <span className="qr-axis-ticks"><span>۰</span><span>۵۰</span><span>۱۰۰</span></span>
        <span />
      </div>
    </div>
  )
}

const RETURN_DELAY_S = 5

/**
 * «بازگشت به وبینار»: back to the class site's /join page this visit came from.
 * `auto` (just completed here): goes back by itself after RETURN_DELAY_S
 * seconds, counting down, unless the visitor cancels to read their report.
 */
function WebinarReturn({ href, auto = false }) {
  const [left, setLeft] = useState(auto ? RETURN_DELAY_S : null)
  useEffect(() => {
    if (!href || left === null) return
    if (left <= 0) {
      window.location.assign(href)
      return
    }
    const id = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(id)
  }, [href, left])
  if (!href) return null
  return (
    <>
      <a href={href} className="btn btn-gold">
        <FiArrowLeft /> بازگشت و ورود به وبینار
      </a>
      {left !== null && (
        <p className="muted" role="status" style={{ flexBasis: '100%', textAlign: 'center', fontSize: 13, margin: 0 }}>
          {left > 0 ? `تا ${fa(left)} ثانیهٔ دیگر به وبینار بازمی‌گردید.` : 'در حال بازگشت به وبینار…'}{' '}
          {left > 0 && (
            <button type="button" className="btn-link" onClick={() => setLeft(null)} style={{ background: 'none', border: 0, padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}>
              می‌خواهم نتیجه را ببینم
            </button>
          )}
        </p>
      )}
    </>
  )
}

/**
 * The way back at the top of the result, where a webinar visitor sees it
 * first: the report below is long, and its own button sits at the bottom.
 */
function WebinarReturnBanner({ href, auto }) {
  if (!href) return null
  return (
    <div
      className="questionnaire-actions is-result"
      style={{ flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginBottom: 20, padding: '14px 16px', border: '1px solid rgba(212,175,55,.45)', borderRadius: 14 }}
    >
      <p style={{ flexBasis: '100%', textAlign: 'center', margin: 0, fontWeight: 600 }}>پرسشنامه ثبت شد؛ اکنون می‌توانید وارد وبینار شوید.</p>
      <WebinarReturn href={href} auto={auto} />
    </div>
  )
}

function ResultView({ result, onRestart, returnTo, autoReturn = false }) {
  const report = result?.report
  if (!report) {
    return (
      <section className="questionnaire-page">
        <div className="container" style={{ maxWidth: 920 }}>
          <div className="questionnaire-result card">
            <WebinarReturnBanner href={returnTo} auto={autoReturn} />
            <div className="questionnaire-result-icon"><FiCheckCircle /></div>
            <span className="badge badge-gold">پرسشنامه ثبت شد</span>
            <h1>از تکمیل پرسشنامه سپاسگزاریم</h1>
            <p className="muted-sub">پاسخ‌های شما با موفقیت ثبت شد.</p>
            <div className="questionnaire-actions is-result">
              <WebinarReturn href={returnTo} />
              <Link href="/courses" className="btn btn-gold">مشاهده دوره‌های آموزشی</Link>
              <button type="button" className="btn btn-outline" onClick={onRestart}><FiRefreshCw /> انجام دوباره</button>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const { knowledge } = report
  return (
    <section className="questionnaire-page">
      <div className="container" style={{ maxWidth: 960 }}>
        <div className="questionnaire-result card qr">
          <WebinarReturnBanner href={returnTo} auto={autoReturn} />
          <div className="questionnaire-result-icon"><FiAward /></div>
          <span className="badge badge-gold">نتیجه ارزیابی شما</span>
          <h1>{knowledge.headline}</h1>
          <p className="muted-sub">{knowledge.text}</p>

          {/* Headline numbers */}
          <div className="qr-stats">
            <div className="qr-stat is-hero">
              <span className="qr-stat-value">{fa(knowledge.score)}٪</span>
              <span className="qr-stat-label">امتیاز دانش مالی</span>
            </div>
            <div className="qr-stat">
              <span className="qr-stat-value">{fa(knowledge.correctCount)} از {fa(knowledge.total)}</span>
              <span className="qr-stat-label">پاسخ صحیح آزمون</span>
            </div>
            <div className="qr-stat">
              <span className="qr-stat-value is-text">{knowledge.label}</span>
              <span className="qr-stat-label">سطح دانش</span>
            </div>
            <div className="qr-stat">
              <span className="qr-stat-value is-text">{report.stage}</span>
              <span className="qr-stat-label">سطح تجربه</span>
            </div>
          </div>

          {/* Quantitative: score per skill area */}
          <div className="qr-block">
            <h2>نمای کلی مهارت‌ها</h2>
            <p className="qr-sub">امتیاز هر حوزه از ۱۰۰، بر اساس پاسخ‌های شما</p>
            <SkillChart dimensions={report.dimensions} />
            <details className="qr-table">
              <summary>نمایش جدول امتیازها</summary>
              <table>
                <thead><tr><th>حوزه</th><th>امتیاز</th><th>وضعیت</th></tr></thead>
                <tbody>
                  {report.dimensions.map((d) => (
                    <tr key={d.key}><td>{d.label}</td><td>{fa(d.score)}</td><td>{band(d.score)}</td></tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>

          {/* Qualitative: what we conclude */}
          <div className="qr-block">
            <h2>تحلیل و پیشنهاد ما</h2>
            <div className="qr-insights">
              {report.insights.map((insight) => {
                const tone = TONE[insight.tone] || TONE.info
                return (
                  <div key={insight.title} className={`qr-insight is-${insight.tone}`}>
                    <span className="qr-insight-icon" aria-hidden="true"><tone.Icon /></span>
                    <div>
                      <span className="qr-insight-tag">{tone.label}</span>
                      <strong>{insight.title}</strong>
                      <p>{insight.text}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Per test question */}
          <div className="qr-block">
            <h2>نتیجه سؤالات آزمون</h2>
            <ul className="qr-topics">
              {report.topics.map((topic) => (
                <li key={topic.id} className={topic.correct ? 'is-correct' : 'is-wrong'}>
                  <span className="qr-topic-head">
                    {topic.correct ? <FiCheckCircle aria-hidden="true" /> : <FiXCircle aria-hidden="true" />}
                    <strong>{topic.label}</strong>
                    <span className="qr-topic-state">{topic.correct ? 'درست' : 'نادرست'}</span>
                  </span>
                  {topic.lesson && <p>{topic.lesson}</p>}
                </li>
              ))}
            </ul>
          </div>

          {(report.strengths.length > 0 || report.needs.length > 0) && (
            <div className="qr-chips-row">
              {report.strengths.length > 0 && (
                <div>
                  <span className="qr-chips-title">نقاط قوت</span>
                  <div className="qr-chips">{report.strengths.map((s) => <span key={s} className="qr-chip is-good"><FiCheck /> {s}</span>)}</div>
                </div>
              )}
              {report.needs.length > 0 && (
                <div>
                  <span className="qr-chips-title">اولویت‌های یادگیری</span>
                  <div className="qr-chips">{report.needs.map((s) => <span key={s} className="qr-chip is-warn"><FiAlertTriangle /> {s}</span>)}</div>
                </div>
              )}
            </div>
          )}

          <div className="questionnaire-result-note">
            نتیجه شما ثبت شد. در صورت نیاز، کارشناس کیاوش برای پیشنهاد مسیر آموزشی مناسب با شما تماس می‌گیرد.
          </div>

          <div className="questionnaire-actions is-result">
            <WebinarReturn href={returnTo} />
            <Link href="/courses" className={returnTo ? 'btn btn-outline' : 'btn btn-gold'}>مشاهده دوره‌های آموزشی</Link>
            <Link href="/contact" className="btn btn-outline">درخواست مشاوره</Link>
            <button type="button" className="btn btn-outline" onClick={onRestart}><FiRefreshCw /> انجام دوباره</button>
          </div>
        </div>
      </div>
    </section>
  )
}

/**
 * `returnTo`: the webinar's /join link, already checked against the allowed
 * origins by the page (lib/webinar-return.js); null when there is none.
 * `prefill`: { name, phone } the class site sent with that link, filled into
 * the last step. Its phone cannot be changed there: the class site lets the
 * visitor in by finding a completed questionnaire under that very number.
 */
export default function QuestionnaireView({ returnTo: returnToProp = null, prefill = null }) {
  const [returnTo, setReturnTo] = useState(returnToProp)
  const [stage, setStage] = useState('intro') // intro | question | contact | result
  const [contact, setContact] = useState({ name: prefill?.name || '', phone: prefill?.phone || '', email: '' })
  const lockedPhone = prefill?.phone || ''
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [submission, setSubmission] = useState(null)
  const [answers, setAnswers] = useState({})
  const [index, setIndex] = useState(0)
  const [result, setResult] = useState(null)
  // Finished on this visit (not a saved report reopened later): only then does
  // the result page send a webinar visitor back by itself.
  const [justCompleted, setJustCompleted] = useState(false)
  const latestRef = useRef({ submission: null, answers: {}, completed: false })

  const question = questions[index]
  const answeredCount = Object.keys(answers).length
  const progress = Math.round((answeredCount / QUESTION_COUNT) * 100)

  useEffect(() => {
    latestRef.current = { submission, answers, completed: stage === 'result' }
  }, [submission, answers, stage])

  // Remember the way back to the webinar for this browser for a day, so a
  // refresh or a sign-in on the way does not lose it.
  useEffect(() => {
    try {
      if (returnToProp) {
        localStorage.setItem(RETURN_KEY, JSON.stringify({ url: returnToProp, at: Date.now() }))
        return
      }
      const saved = JSON.parse(localStorage.getItem(RETURN_KEY) || 'null')
      if (saved?.url && Date.now() - Number(saved.at) < RETURN_TTL_MS) setReturnTo(saved.url)
      else localStorage.removeItem(RETURN_KEY)
    } catch {}
  }, [returnToProp])

  // Restore an unfinished draft after an accidental refresh, or the last
  // finished report. The token only unlocks this browser's own draft.
  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
      if (draft?.submission?.id && draft?.submission?.token && !draft.completed) {
        // A draft's blank fields do not wipe what the webinar link filled in,
        // and the webinar's phone always wins.
        const saved = Object.fromEntries(Object.entries(draft.contact || {}).filter(([, v]) => v))
        setContact((prev) => ({ ...prev, ...saved, ...(lockedPhone ? { phone: lockedPhone } : {}) }))
        setSubmission(draft.submission)
        setAnswers(draft.answers && typeof draft.answers === 'object' ? draft.answers : {})
        setIndex(Math.max(0, Math.min(QUESTION_COUNT - 1, Number(draft.index) || 0)))
        setStage(draft.stage === 'contact' ? 'contact' : 'question')
        return
      }
      // The class site sends a visitor here only when the server has no
      // completed questionnaire for their phone, so a report this browser kept
      // from before (one since deleted, or someone else's) is stale: showing it
      // would send them back to a webinar that refuses them again.
      if (returnToProp) {
        localStorage.removeItem(RESULT_KEY)
        return
      }
      const saved = JSON.parse(localStorage.getItem(RESULT_KEY) || 'null')
      if (saved?.report) {
        setResult(saved)
        setStage('result')
      }
    } catch {}
  }, [])

  useEffect(() => {
    function prefill() {
      api
        .get('/auth/me')
        .then((u) => {
          const email = u.email && !u.email.endsWith('@kiawosch.local') ? u.email : ''
          setContact((prev) => ({
            name: prev.name || u.name || '',
            phone: prev.phone || u.phone || '',
            email: prev.email || email,
          }))
        })
        .catch(() => {})
    }
    prefill()
    window.addEventListener(AUTH_EVENT, prefill)
    return () => window.removeEventListener(AUTH_EVENT, prefill)
  }, [])

  useEffect(() => {
    if (stage !== 'intro') window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [index, stage])

  // Best effort: if the tab closes before completion, the API learns the
  // draft was abandoned. Without contact details it stays a local row.
  useEffect(() => {
    function sendAbandonedDraft() {
      const { submission: draftSubmission, answers: draftAnswers, completed } = latestRef.current
      if (!draftSubmission?.id || !draftSubmission?.token || completed || !Object.keys(draftAnswers || {}).length) return
      try {
        const payload = JSON.stringify({ token: draftSubmission.token, answers: draftAnswers })
        navigator.sendBeacon(
          `/api/questionnaire/${draftSubmission.id}/abandon`,
          new Blob([payload], { type: 'application/json' }),
        )
      } catch {}
    }
    window.addEventListener('pagehide', sendAbandonedDraft)
    return () => window.removeEventListener('pagehide', sendAbandonedDraft)
  }, [])

  function persistDraft(next = {}) {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ submission, contact, answers, index, stage, completed: false, ...next }),
      )
    } catch {}
  }

  function saveProgress(nextAnswers, nextIndex = index) {
    persistDraft({ answers: nextAnswers, index: nextIndex })
    if (!submission?.id || !submission?.token) return
    api
      .post(`/questionnaire/${submission.id}/progress`, { token: submission.token, answers: nextAnswers })
      .catch(() => {})
  }

  async function start() {
    setError('')
    if (submission?.id) {
      setStage('question')
      return
    }
    setLoading(true)
    try {
      const res = await api.post('/questionnaire/start', getAttribution())
      const nextSubmission = { id: res.id, token: res.token }
      setSubmission(nextSubmission)
      setAnswers({})
      setIndex(0)
      setStage('question')
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ submission: nextSubmission, contact, answers: {}, index: 0, stage: 'question', completed: false }),
        )
      } catch {}
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function choose(optionIndex) {
    const key = String(question.id)
    let nextAnswers
    if (question.type === 'multi') {
      const current = Array.isArray(answers[key]) ? answers[key] : []
      let next
      if (optionIndex === 0) {
        next = current.includes(0) ? [] : [0]
      } else {
        next = current.includes(optionIndex) ? current.filter((v) => v !== optionIndex) : [...current.filter((v) => v !== 0), optionIndex]
        next.sort((a, b) => a - b)
      }
      nextAnswers = { ...answers, [key]: next }
      if (!next.length) delete nextAnswers[key]
    } else {
      nextAnswers = { ...answers, [key]: optionIndex }
    }
    setAnswers(nextAnswers)
    setError('')
    saveProgress(nextAnswers)
  }

  function next() {
    if (!answerIsSet(question, answers)) {
      setError('برای ادامه، ابتدا پاسخ این سؤال را انتخاب کنید')
      return
    }
    setError('')
    if (index < QUESTION_COUNT - 1) {
      const nextIndex = index + 1
      setIndex(nextIndex)
      persistDraft({ index: nextIndex })
      return
    }
    // All questions answered: the last step asks who the result belongs to.
    setStage('contact')
    persistDraft({ stage: 'contact' })
  }

  function back() {
    setError('')
    if (index === 0) {
      setStage('intro')
      return
    }
    const prevIndex = index - 1
    setIndex(prevIndex)
    persistDraft({ index: prevIndex })
  }

  function validateContact() {
    const errors = {}
    if (contact.name.trim().length < 2) errors.name = 'نام و نام خانوادگی را وارد کنید'
    if (!/^09\d{9}$/.test(normalizePhone(contact.phone))) errors.phone = 'شماره موبایل معتبر نیست'
    if (contact.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) errors.email = 'ایمیل وارد شده معتبر نیست'
    return errors
  }

  async function complete(e) {
    e.preventDefault()
    const errors = validateContact()
    setFieldErrors(errors)
    setError('')
    if (Object.keys(errors).length || !submission?.id || !submission?.token) return

    setLoading(true)
    try {
      const body = {
        answers,
        name: contact.name.trim(),
        phone: normalizePhone(contact.phone),
        email: contact.email.trim(),
        ...getAttribution(),
      }
      let res
      try {
        res = await api.post(`/questionnaire/${submission.id}/complete`, { ...body, token: submission.token })
      } catch (err) {
        // A draft this browser kept whose submission is gone on the server
        // (deleted by an admin): the answers are still here, so they go into a
        // new submission instead of dead-ending on "not found".
        if (err.status !== 404) throw err
        const fresh = await api.post('/questionnaire/start', getAttribution())
        setSubmission({ id: fresh.id, token: fresh.token })
        res = await api.post(`/questionnaire/${fresh.id}/complete`, { ...body, token: fresh.token })
      }
      setResult(res.result)
      setJustCompleted(true)
      setStage('result')
      latestRef.current.completed = true
      try {
        localStorage.removeItem(DRAFT_KEY)
        if (res.result?.report) localStorage.setItem(RESULT_KEY, JSON.stringify(res.result))
      } catch {}
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function restart() {
    try {
      localStorage.removeItem(RESULT_KEY)
      localStorage.removeItem(DRAFT_KEY)
    } catch {}
    setResult(null)
    setSubmission(null)
    setAnswers({})
    setIndex(0)
    setStage('intro')
  }

  if (stage === 'result' && result) {
    return <ResultView result={result} onRestart={restart} returnTo={returnTo} autoReturn={justCompleted} />
  }

  if (stage === 'question') {
    const key = String(question.id)
    const value = answers[key]
    const isLast = index === QUESTION_COUNT - 1
    const compactClass = compactOptionClass(question)
    return (
      <section className="questionnaire-page">
        <div className="container" style={{ maxWidth: 860 }}>
          <div className="questionnaire-card card">
            <div className="questionnaire-topline">
              <span className="questionnaire-section">{SECTION_LABELS[question.section]}</span>
              <span className="questionnaire-count">سؤال {fa(index + 1)} از {fa(QUESTION_COUNT)}</span>
            </div>

            <div className="questionnaire-progress" aria-label={`پیشرفت ${progress} درصد`}>
              <span style={{ width: `${progress}%` }} />
            </div>

            <h1 className="questionnaire-title">{question.question}</h1>
            <p className="questionnaire-hint">{question.hint || ' '}</p>

            <div className={`questionnaire-options${compactClass}`}>
              {question.options.map((option, optionIndex) => {
                const selected = question.type === 'multi'
                  ? Array.isArray(value) && value.includes(optionIndex)
                  : value === optionIndex
                return (
                  <button
                    key={option}
                    type="button"
                    className={`questionnaire-option${selected ? ' is-selected' : ''}`}
                    onClick={() => choose(optionIndex)}
                    aria-pressed={selected}
                  >
                    <span className="questionnaire-check">{selected && <FiCheck />}</span>
                    <span>{option}</span>
                  </button>
                )
              })}
            </div>

            {error && <div className="alert alert-error questionnaire-alert">{error}</div>}

            <div className="questionnaire-actions">
              <button type="button" className="btn btn-outline" onClick={back} disabled={loading}>
                <FiArrowRight /> قبلی
              </button>
              <button type="button" className="btn btn-gold" onClick={next} disabled={loading}>
                {isLast ? 'ادامه' : 'بعدی'} <FiArrowLeft />
              </button>
            </div>
          </div>
        </div>
      </section>
    )
  }

  if (stage === 'contact') {
    return (
      <section className="questionnaire-page">
        <div className="container" style={{ maxWidth: 620 }}>
          <form className="card questionnaire-contact-card" onSubmit={complete} noValidate>
            <div className="questionnaire-progress" aria-label="پیشرفت ۱۰۰ درصد">
              <span style={{ width: '100%' }} />
            </div>
            <h2>آخرین قدم: نتیجه‌تان آماده است</h2>
            <p className="muted">برای مشاهده نتیجه و تحلیل ارزیابی، نام و شماره موبایل خود را وارد کنید.</p>

            <div className={`field${fieldErrors.name ? ' has-error' : ''}`}>
              <label>نام و نام خانوادگی *</label>
              <Input
                value={contact.name}
                onChange={(e) => {
                  setContact({ ...contact, name: e.target.value })
                  setFieldErrors((prev) => ({ ...prev, name: '' }))
                }}
                placeholder="مثلاً: رضا احمدی"
                autoComplete="name"
                aria-invalid={!!fieldErrors.name}
              />
              <FieldError message={fieldErrors.name} />
            </div>

            <div className={`field${fieldErrors.phone ? ' has-error' : ''}`}>
              <label>شماره موبایل *</label>
              <Input
                type="tel"
                value={contact.phone}
                readOnly={Boolean(lockedPhone)}
                onChange={(e) => {
                  if (lockedPhone) return
                  setContact({ ...contact, phone: e.target.value })
                  setFieldErrors((prev) => ({ ...prev, phone: '' }))
                }}
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                autoComplete="tel"
                inputMode="tel"
                dir="ltr"
                style={{ textAlign: 'right' }}
                aria-invalid={!!fieldErrors.phone}
              />
              {lockedPhone && <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>همان شماره‌ای که با آن وارد جلسه شده‌اید.</p>}
              <FieldError message={fieldErrors.phone} />
            </div>

            <div className={`field${fieldErrors.email ? ' has-error' : ''}`}>
              <label>ایمیل (اختیاری)</label>
              <Input
                type="email"
                value={contact.email}
                onChange={(e) => {
                  setContact({ ...contact, email: e.target.value })
                  setFieldErrors((prev) => ({ ...prev, email: '' }))
                }}
                placeholder="you@example.com"
                autoComplete="email"
                dir="ltr"
                style={{ textAlign: 'right' }}
                aria-invalid={!!fieldErrors.email}
              />
              <FieldError message={fieldErrors.email} />
            </div>

            {error && <div className="alert alert-error questionnaire-alert">{error}</div>}

            <div className="questionnaire-actions">
              <button
                type="button"
                className="btn btn-outline"
                disabled={loading}
                onClick={() => {
                  setStage('question')
                  persistDraft({ stage: 'question' })
                }}
              >
                <FiArrowRight /> قبلی
              </button>
              <button type="submit" className="btn btn-gold" disabled={loading}>
                {loading ? <FiLoader className="spin" /> : <>مشاهده نتیجه <FiArrowLeft /></>}
              </button>
            </div>
          </form>
        </div>
      </section>
    )
  }

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <span className="badge badge-gold"><FiClipboard /> پرسشنامه ارزیابی</span>
          <h1 className="mt-2">مسیر مناسب معامله‌گری‌ات را پیدا کن</h1>
          <p className="muted-sub mt-1">
            با پاسخ به ۲۰ سؤال کوتاه، سطح دانش، هدف و آمادگی شما برای شروع مسیر آموزشی ارزیابی می‌شود.
          </p>
        </div>
      </section>

      <section className="questionnaire-page is-contact">
        <div className="container" style={{ maxWidth: 860 }}>
          <div className="grid grid-2 questionnaire-intro-grid">
            <div className="card questionnaire-intro-card">
              <div className="questionnaire-intro-icon"><FiUserCheck /></div>
              <h2>این ارزیابی چه کمکی می‌کند؟</h2>
              <ul>
                <li>سطح دانش مالی شما با یک آزمون کوتاه سنجیده می‌شود.</li>
                <li>نقاط قوت و ضعف شما در مدیریت ریسک، کنترل هیجان و ارزیابی استراتژی مشخص می‌شود.</li>
                <li>در پایان، نتیجه را با نمودار و پیشنهاد مسیر یادگیری مشاهده می‌کنید.</li>
              </ul>
              <div className="questionnaire-time">زمان تقریبی پاسخ‌گویی: کمتر از ۳ دقیقه</div>
            </div>

            <div className="card questionnaire-contact-card qr-start-card">
              <h2>{submission?.id ? 'پرسشنامه‌ای نیمه‌تمام دارید' : 'آماده‌اید؟'}</h2>
              <p className="muted">
                {submission?.id
                  ? `${fa(answeredCount)} سؤال از ${fa(QUESTION_COUNT)} را پاسخ داده‌اید. از همان‌جا ادامه دهید.`
                  : 'به سؤال‌ها پاسخ دهید؛ در پایان، با وارد کردن نام و شماره موبایل، نتیجه ارزیابی را می‌بینید.'}
              </p>
              {error && <div className="alert alert-error questionnaire-alert">{error}</div>}
              <button type="button" className="btn btn-gold questionnaire-start-btn" disabled={loading} onClick={start}>
                {loading ? <FiLoader className="spin" /> : <FiArrowLeft />}
                {submission?.id ? 'ادامه پرسشنامه' : 'شروع پرسشنامه'}
              </button>
              {submission?.id && (
                <button type="button" className="btn btn-outline questionnaire-start-btn mt-2" disabled={loading} onClick={restart}>
                  <FiX /> شروع از ابتدا
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
