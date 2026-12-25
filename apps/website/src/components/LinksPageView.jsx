'use client'

import { useEffect, useMemo, useState } from 'react'
import { FiCopy, FiCheck, FiExternalLink, FiSearch, FiSmartphone, FiShare, FiPlusSquare, FiSun, FiMoon } from 'react-icons/fi'

// The links page (app/[slug], e.g. /kia-links): each link with a button that copies its
// address, ready to paste in a chat. Made to live on a phone's home screen.

/** A site path (/questionnaire) as a full address, so a pasted link works anywhere. */
const absolute = (url) => (url.startsWith('/') && typeof window !== 'undefined' ? `${window.location.origin}${url}` : url)
// What the list shows: the same on the server and in the browser, so a site path stays a path.
const shown = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/^(tel|mailto):/, '')

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // No clipboard API (an http page, an old in-app browser): the old way.
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:-1000px;opacity:0'
    document.body.appendChild(area)
    area.select()
    area.setSelectionRange(0, text.length)
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {}
    area.remove()
    return ok
  }
}

/**
 * Offers to add the page to the home screen: Android's own prompt where the browser
 * gives one, and the steps on an iPhone or iPad, which has no prompt. Nothing once the
 * page is already opened from the home screen.
 */
function AddToHomeScreen() {
  const [prompt, setPrompt] = useState(null)
  const [ios, setIos] = useState(false)
  const [installed, setInstalled] = useState(true)
  const [help, setHelp] = useState(false)

  useEffect(() => {
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
    setInstalled(standalone)
    const ua = navigator.userAgent
    setIos(/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1))
    const onPrompt = (e) => {
      e.preventDefault()
      setPrompt(e)
    }
    const onInstalled = () => setInstalled(true)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed || (!prompt && !ios)) return null

  if (prompt) {
    return (
      <button
        type="button"
        className="lp-install"
        onClick={async () => {
          prompt.prompt()
          await prompt.userChoice.catch(() => null)
          setPrompt(null)
        }}
      >
        <FiSmartphone /> افزودن به صفحه اصلی گوشی
      </button>
    )
  }

  return (
    <div className="lp-install-help">
      <button type="button" className="lp-install" onClick={() => setHelp((v) => !v)} aria-expanded={help}>
        <FiSmartphone /> افزودن به صفحه اصلی گوشی
      </button>
      {help && (
        <ol>
          <li>در Safari دکمه اشتراک‌گذاری <FiShare aria-label="Share" /> پایین صفحه را بزنید.</li>
          <li>«Add to Home Screen» <FiPlusSquare aria-hidden /> را انتخاب کنید.</li>
          <li>«Add» را بزنید؛ این صفحه مثل یک برنامه روی گوشی می‌ماند.</li>
        </ol>
      )}
    </div>
  )
}

/**
 * Day/night switch: the page has no site header, so it carries its own. Same stored
 * `theme-choice` as the header's toggle (public/theme-bootstrap.js applies it before
 * paint), so a choice made here holds on the rest of the site and back.
 */
function ThemeToggle() {
  const [theme, setTheme] = useState('dark')

  useEffect(() => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark')
  }, [])

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.setAttribute('data-theme', next)
    try {
      localStorage.setItem('theme-choice', next)
    } catch {}
    setTheme(next)
  }

  const label = theme === 'dark' ? 'تغییر به حالت روز' : 'تغییر به حالت شب'
  return (
    <button type="button" className="lp-theme" onClick={toggle} title={label} aria-label={label}>
      {theme === 'dark' ? <FiSun /> : <FiMoon />}
    </button>
  )
}

export default function LinksPageView({ title, description, links }) {
  const [copied, setCopied] = useState(null)
  const [failed, setFailed] = useState(false)
  const [q, setQ] = useState('')

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return needle ? links.filter((l) => l.title.toLowerCase().includes(needle) || l.url.toLowerCase().includes(needle)) : links
  }, [links, q])

  async function copy(key, text) {
    const ok = await copyText(text)
    setFailed(!ok)
    setCopied(ok ? key : null)
    if (ok) setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800)
  }

  // Only the address: the title stays on the page, not in what is pasted.
  const asText = (l) => absolute(l.url)

  return (
    <main className="lp">
      <header className="lp-head">
        <ThemeToggle />
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        <div className="lp-actions">
          {links.length > 1 && (
            <button type="button" className="lp-btn" onClick={() => copy('all', list.map(asText).join('\n'))}>
              {copied === 'all' ? <FiCheck /> : <FiCopy />} {copied === 'all' ? 'کپی شد' : `کپی همه (${list.length.toLocaleString('fa-IR')})`}
            </button>
          )}
          <AddToHomeScreen />
        </div>
        {links.length > 8 && (
          <label className="lp-search">
            <FiSearch aria-hidden />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در لینک‌ها" />
          </label>
        )}
      </header>

      {failed && <div className="lp-alert" role="alert">کپی نشد؛ لینک را نگه دارید و دستی کپی کنید.</div>}

      <ul className="lp-list">
        {list.map((l, i) => {
          const key = `${i}|${l.url}`
          const done = copied === key
          return (
            <li key={key} className="lp-item">
              <a href={l.url} target={l.url.startsWith('/') ? undefined : '_blank'} rel="noreferrer" className="lp-link">
                <span className="lp-title">{l.title}</span>
                <span className="lp-url" dir="ltr">{shown(l.url)}</span>
              </a>
              <div className="lp-item-actions">
                <button type="button" className={`lp-copy${done ? ' is-done' : ''}`} onClick={() => copy(key, asText(l))} aria-label={`کپی ${l.title}`}>
                  {done ? <FiCheck /> : <FiCopy />}
                  <span>{done ? 'کپی شد' : 'کپی'}</span>
                </button>
                <a href={l.url} target={l.url.startsWith('/') ? undefined : '_blank'} rel="noreferrer" className="lp-open" aria-label={`باز کردن ${l.title}`}>
                  <FiExternalLink />
                </a>
              </div>
            </li>
          )
        })}
      </ul>
      {!list.length && <p className="lp-empty">{links.length ? 'لینکی با این جستجو نیست.' : 'هنوز لینکی اضافه نشده است.'}</p>}
    </main>
  )
}
