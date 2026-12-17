'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { FiTrendingUp, FiPieChart } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import AdminPageReport from './AdminPageReport.jsx'
import AdminLinkReport from './AdminLinkReport.jsx'

// The site's reports in one place: page visits and campaigns, and short links. Each tab
// keeps its own permission (server lib/roles.js), so an account sees only the tabs it
// may open. The tab is in the URL (?tab=links) so it can be linked to and survives a reload.
const TABS = [
  { key: 'pages', perm: 'page-report', label: 'بازدید صفحات و کمپین‌ها', Icon: FiTrendingUp, View: AdminPageReport },
  { key: 'links', perm: 'link-report', label: 'گزارش لینک‌های کوتاه', Icon: FiPieChart, View: AdminLinkReport },
]

export default function AdminReports() {
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()
  const [permissions, setPermissions] = useState(null)

  useEffect(() => {
    api.get('/auth/me').then((me) => setPermissions(me.permissions || [])).catch(() => setPermissions([]))
  }, [])

  if (!permissions) return null
  const tabs = TABS.filter((t) => permissions.includes(t.perm))
  if (!tabs.length) return null
  const active = tabs.find((t) => t.key === search.get('tab')) || tabs[0]
  const { View } = active

  return (
    <>
      {tabs.length > 1 && (
        <div className="row mb-2" style={{ gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="گزارش‌ها">
          {tabs.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={key === active.key}
              className={`btn btn-sm ${key === active.key ? 'btn-gold' : 'btn-outline'}`}
              onClick={() => router.replace(key === TABS[0].key ? pathname : `${pathname}?tab=${key}`, { scroll: false })}
            >
              <Icon /> {label}
            </button>
          ))}
        </div>
      )}
      <div role="tabpanel">
        <View key={active.key} />
      </div>
    </>
  )
}
