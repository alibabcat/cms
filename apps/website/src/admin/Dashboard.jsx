'use client'

import { useEffect, useState, useMemo } from 'react'
import { api, toman } from '@/lib/api.js'
import { FiDollarSign, FiCheckCircle, FiShoppingBag, FiUsers, FiBookOpen, FiFileText, FiTrendingUp, FiBarChart } from 'react-icons/fi'

const periodLabels = {
  hour: 'ساعتی',
  day: 'روزانه',
  month: 'ماهانه',
}

export default function Dashboard() {
  const [stats, setStats] = useState(null)
  const [revenue, setRevenue] = useState([])
  const [period, setPeriod] = useState('day')

  useEffect(() => {
    api.get('/stats').then(setStats).catch(() => {})
  }, [])

  useEffect(() => {
    api.get(`/stats/revenue?period=${period}`).then(setRevenue).catch(() => setRevenue([]))
  }, [period])

  const cards = [
    { label: 'درآمد پرداخت‌شده', value: `${toman(stats?.revenue)} تومان`, Icon: FiDollarSign },
    { label: 'سفارش‌های موفق', value: stats?.paidOrders ?? '—', Icon: FiCheckCircle },
    { label: 'کل سفارش‌ها', value: stats?.orders ?? '—', Icon: FiShoppingBag },
    { label: 'کاربران ثبت‌نام‌شده', value: stats?.users ?? '—', Icon: FiUsers },
    { label: 'دورهمی‌ها', value: stats?.events ?? '—', Icon: FiBookOpen },
    { label: 'مقالات', value: stats?.articles ?? '—', Icon: FiFileText },
  ]

  // Build a simple SVG bar chart from the revenue data
  const chartData = useMemo(() => {
    if (!revenue.length) return null
    const maxRev = Math.max(...revenue.map((r) => r.revenue), 1)
    const maxCount = Math.max(...revenue.map((r) => r.count), 1)
    return {
      maxRev,
      maxCount,
      bars: revenue.slice(-30).map((r) => ({
        ...r,
        revPct: (r.revenue / maxRev) * 100,
        countPct: (r.count / maxCount) * 100,
      })),
    }
  }, [revenue])

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>داشبورد</h2>
      </div>

      {/* Stat cards */}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', marginBottom: 28 }}>
        {cards.map(({ label, value, Icon }) => (
          <div className="card" key={label} style={{ textAlign: 'right' }}>
            <div className="icon" style={{ margin: '0 0 14px 0' }}>
              <Icon size={22} />
            </div>
            <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--gold)' }}>{value}</div>
            <div className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Revenue chart */}
      <div className="card" style={{ padding: 24, marginBottom: 24 }}>
        <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 12 }}>
          <h3 style={{ fontSize: 18, fontWeight: 900, color: 'var(--gold)' }}>
            <FiBarChart style={{ verticalAlign: -2 }} /> گزارش درآمد {periodLabels[period]}
          </h3>
          <div className="row" style={{ gap: 6 }}>
            {['hour', 'day', 'month'].map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`btn btn-sm ${period === p ? 'btn-gold' : 'btn-outline'}`}
                style={{ fontSize: 13, padding: '6px 14px' }}
              >
                {periodLabels[p]}
              </button>
            ))}
          </div>
        </div>

        {chartData ? (
          <>
            {/* Summary row */}
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginBottom: 20 }}>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 10, border: '1px solid var(--border)' }}>
                <div className="muted" style={{ fontSize: 12 }}>مجموع درآمد</div>
                <strong style={{ fontSize: 18, color: 'var(--gold)' }}>{toman(chartData.bars.reduce((s, b) => s + b.revenue, 0))} تومان</strong>
              </div>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 10, border: '1px solid var(--border)' }}>
                <div className="muted" style={{ fontSize: 12 }}>تعداد پرداخت‌ها</div>
                <strong style={{ fontSize: 18, color: 'var(--green)' }}>{chartData.bars.reduce((s, b) => s + b.count, 0)}</strong>
              </div>
              <div style={{ background: 'var(--bg-2)', padding: 14, borderRadius: 10, border: '1px solid var(--border)' }}>
                <div className="muted" style={{ fontSize: 12 }}>میانگین هر پرداخت</div>
                <strong style={{ fontSize: 18, color: 'var(--gold)' }}>
                  {toman(
                    Math.round(
                      chartData.bars.reduce((s, b) => s + b.revenue, 0) /
                        Math.max(chartData.bars.reduce((s, b) => s + b.count, 0), 1)
                    )
                  )} تومان
                </strong>
              </div>
            </div>

            {/* Bar chart */}
            <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
              <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 200, minWidth: chartData.bars.length * 40 }}>
                {chartData.bars.map((b, i) => (
                  <div
                    key={i}
                    style={{
                      flex: '0 0 36px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      height: '100%',
                      justifyContent: 'flex-end',
                      position: 'relative',
                    }}
                    title={`${b.bucket}\n${toman(b.revenue)} تومان\n${b.count} پرداخت`}
                  >
                    <span style={{ fontSize: 10, color: 'var(--gold)', marginBottom: 4, whiteSpace: 'nowrap' }}>
                      {b.revenue > 0 ? toman(b.revenue) : ''}
                    </span>
                    <div
                      style={{
                        width: '100%',
                        height: `${Math.max(b.revPct, 2)}%`,
                        background: 'linear-gradient(180deg, var(--gold) 0%, var(--gold-mid) 100%)',
                        borderRadius: '4px 4px 0 0',
                        transition: 'height 0.3s ease',
                        minHeight: b.revenue > 0 ? 4 : 0,
                      }}
                    />
                    <span style={{ fontSize: 9, color: 'var(--muted)', marginTop: 4, whiteSpace: 'nowrap', transform: 'rotate(-60deg)', transformOrigin: 'center top' }}>
                      {b.bucket.slice(-5)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="empty" style={{ padding: 40 }}>
            <FiTrendingUp size={32} style={{ color: 'var(--muted)', marginBottom: 12 }} />
            <p>داده‌ای برای نمایش وجود ندارد.</p>
          </div>
        )}
      </div>

      {/* Recent orders */}
      {stats?.recentOrders?.length > 0 && (
        <div className="card" style={{ padding: 24 }}>
          <h3 style={{ fontSize: 16, fontWeight: 900, marginBottom: 16, color: 'var(--gold)' }}>
            <FiShoppingBag style={{ verticalAlign: -2 }} /> آخرین سفارش‌ها
          </h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>مشتری</th>
                  <th>مبلغ</th>
                  <th>وضعیت</th>
                  <th>تاریخ</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td>{o.id}</td>
                    <td>{o.customerName}</td>
                    <td>{toman(o.total)}</td>
                    <td>
                      <span className={`badge ${o.status === 'PAID' ? '' : 'badge-gold'}`}>
                        {o.status === 'PAID' ? 'پرداخت شده' : o.status === 'PENDING' ? 'در انتظار' : o.status === 'FAILED' ? 'ناموفق' : o.status}
                      </span>
                    </td>
                    <td>{new Date(o.createdAt).toLocaleDateString('fa-IR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}
