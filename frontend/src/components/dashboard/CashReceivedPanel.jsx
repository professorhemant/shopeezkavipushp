import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, Smartphone, CreditCard } from 'lucide-react'
import { dashboardAPI } from '../../api'
import { formatCurrency } from '../../utils/formatters'

const rupee = (n) => formatCurrency(n || 0).replace(/\.00$/, '')
const SOURCES = [
  { key: 'sales', label: 'Invoices' },
  { key: 'bookings', label: 'Bridal bookings' },
  { key: 'dispatch', label: 'Bridal dispatch' },
]
const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })

function Block({ title, data }) {
  const t = data?.total || {}
  return (
    <div>
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{title}</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-emerald-50 px-3 py-2.5">
          <p className="flex items-center gap-1 text-xs text-emerald-700 font-medium"><Banknote className="h-3.5 w-3.5" /> Cash</p>
          <p className="text-lg font-bold text-emerald-800">{rupee(t.cash)}</p>
        </div>
        <div className="rounded-lg bg-violet-50 px-3 py-2.5">
          <p className="flex items-center gap-1 text-xs text-violet-700 font-medium"><Smartphone className="h-3.5 w-3.5" /> Online (UPI / bank)</p>
          <p className="text-lg font-bold text-violet-800">{rupee(t.online)}</p>
        </div>
      </div>
      <div className="flex items-center justify-between mt-2 text-xs text-slate-500">
        <span className="flex items-center gap-1"><CreditCard className="h-3.5 w-3.5" /> Card {rupee(t.card)}</span>
        <span className="font-semibold text-slate-700">Total {rupee(t.total)}</span>
      </div>
      <div className="mt-2 border-t border-slate-100 pt-2 space-y-1">
        {SOURCES.map((s) => {
          const x = data?.sources?.[s.key] || {}
          return (
            <div key={s.key} className="flex justify-between text-xs">
              <span className="text-slate-500">{s.label}</span>
              <span className="text-slate-700">
                Cash {rupee(x.cash)} · Online {rupee((x.online || 0) + (x.card || 0))}
              </span>
            </div>
          )
        })}
        {(data?.security_refunds?.total || 0) > 0 && (
          <div className="flex justify-between text-xs">
            <span className="text-orange-600">Deposits returned</span>
            <span className="text-orange-700">Cash {rupee(data.security_refunds.cash)} · Online {rupee(data.security_refunds.online + data.security_refunds.card)}</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default function CashReceivedPanel() {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    dashboardAPI.getCashReceived()
      .then((r) => { if (alive) setData(r.data?.data || null) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [])

  if (failed) return null
  if (!data) return <div className="bg-white border border-slate-200 rounded-xl h-40 animate-pulse" />

  const max = Math.max(1, ...data.last7.map((d) => d.total))
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-800">Money received</h2>
        <Link to="/daybook/total-received" className="text-xs text-amber-700 hover:underline">Open Day Book</Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Block title="Today" data={data.today} />
        <Block title="This month" data={data.month} />
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Last 7 days</p>
          <div className="flex items-end gap-1.5 h-28">
            {data.last7.map((d) => (
              <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full" title={`${d.date}: cash ${rupee(d.cash)}, online ${rupee(d.online + d.card)}`}>
                <div className="w-full flex flex-col justify-end rounded-t overflow-hidden" style={{ height: `${(d.total / max) * 100}%`, minHeight: d.total ? 3 : 0 }}>
                  <div className="bg-violet-400" style={{ flex: d.online + d.card }} />
                  <div className="bg-emerald-400" style={{ flex: d.cash }} />
                </div>
                <span className="text-[10px] text-slate-400 mt-1">{dayLabel(d.date)}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-3 mt-2 text-[10px] text-slate-500">
            <span><i className="inline-block w-2 h-2 rounded-sm bg-emerald-400 mr-1" />Cash</span>
            <span><i className="inline-block w-2 h-2 rounded-sm bg-violet-400 mr-1" />Online + card</span>
          </div>
        </div>
      </div>
    </div>
  )
}
