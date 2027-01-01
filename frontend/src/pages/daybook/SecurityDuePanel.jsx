import { useEffect, useState } from 'react'
import { Edit2, Trash2 } from 'lucide-react'
import { dayBookAPI } from '../../api'
import { formatCurrency, formatDate } from '../../utils/formatters'

// Local calendar date (toISOString would still be yesterday early in the morning in India)
const localDate = (d = new Date()) => d.toLocaleDateString('en-CA')
const monthStart = () => { const d = new Date(); return localDate(new Date(d.getFullYear(), d.getMonth(), 1)) }
const monthEnd = () => { const d = new Date(); return localDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
const input = 'border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400'

const entries = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`

function Table({ heads, rows, empty }) {
  return (
    <div className="overflow-auto max-h-96">
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-500 uppercase sticky top-0 bg-white">
          <tr>{heads.map((h, i) => <th key={i} className={`px-4 py-2 ${i === 3 ? 'text-right' : i >= 4 ? 'text-center' : 'text-left'}`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length ? rows : <tr><td colSpan={heads.length} className="text-center px-4 py-5 text-slate-500 text-xs">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Security refunded, and security still to be refunded, between two dates.
 * canEditPast: without it, only today's refunds can be edited or deleted.
 */
export default function SecurityDuePanel({ refreshKey, onRefund, onEdit, onDelete, canEditPast }) {
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(monthEnd())
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const wrongOrder = Boolean(from && to && from > to)

  useEffect(() => {
    if (!from || !to || wrongOrder) return undefined
    let current = true
    setError('')
    dayBookAPI.getSecurityDue(from, to)
      .then((res) => { if (current) setData(res.data.data) })
      .catch(() => { if (current) { setData(null); setError('Could not load the security details') } })
    return () => { current = false }
  }, [from, to, wrongOrder, refreshKey])

  const today = localDate()
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
      <div className="px-4 py-3 border-b bg-red-50 border-red-100 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-red-800">Security — Refunded and To Be Refunded</h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <label className="flex items-center gap-1.5">From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
          </label>
          <label className="flex items-center gap-1.5">To
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
          </label>
        </div>
      </div>
      {wrongOrder || error ? (
        <p className="px-4 py-5 text-sm text-red-600">{wrongOrder ? 'The From date must be before the To date.' : error}</p>
      ) : data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-slate-100">
          <section>
            <div className="px-4 py-3 border-b">
              <p className="text-sm font-medium text-slate-600">Security refunded</p>
              <p className="text-xl font-bold text-green-700">{formatCurrency(data.refunded)}</p>
              <p className="text-xs text-slate-500">
                {entries(data.refunded_count)} · Cash: {formatCurrency(data.refunded_cash)} · Online: {formatCurrency(data.refunded_online)}
              </p>
            </div>
            <Table heads={['Refund Date', 'Slip No.', 'Customer', 'Amount', 'Mode', 'Actions']} empty="No security was refunded in these dates."
              rows={(data.refund_rows || []).map((r) => (
                <tr key={r.id} className="border-b hover:bg-slate-50">
                  <td className="px-4 py-2 text-slate-700 whitespace-nowrap">{formatDate(r.date)}</td>
                  <td className="px-4 py-2 text-amber-600 font-medium">{r.slip_no || '-'}</td>
                  <td className="px-4 py-2 text-slate-700">{r.customer_name || '-'}</td>
                  <td className="px-4 py-2 text-right font-semibold text-slate-800">{formatCurrency(r.amount)}</td>
                  <td className="px-4 py-2 text-center text-slate-600">{r.payment_mode === 'cash' ? 'Cash' : 'Online'}</td>
                  <td className="px-4 py-2">
                    {(canEditPast || r.date === today) && (
                      <div className="flex items-center justify-center gap-1.5">
                        <button onClick={() => onEdit(r)} title="Edit" aria-label="Edit" className="p-1 rounded hover:bg-amber-50 text-slate-400 hover:text-amber-600"><Edit2 className="h-4 w-4" /></button>
                        <button onClick={() => onDelete(r)} title="Delete" aria-label="Delete" className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))} />
          </section>
          <section className="border-t lg:border-t-0">
            <div className="px-4 py-3 border-b">
              <p className="text-sm font-medium text-slate-600">Security to be refunded</p>
              <p className="text-xl font-bold text-red-700">{formatCurrency(data.to_refund)}</p>
              <p className="text-xs text-slate-500">{entries(data.to_refund_count)} · by return date</p>
            </div>
            <Table heads={['Return Date', 'Slip No.', 'Customer', 'Security', '']}
              empty="Nothing to be refunded in these dates. Security is counted once its amount and return date are entered in Bridal Dispatch."
              rows={data.rows.map((r) => (
                <tr key={r.id} className="border-b hover:bg-slate-50">
                  <td className="px-4 py-2 text-slate-700 whitespace-nowrap">
                    {formatDate(r.return_date)}
                    {r.return_date < today && <span className="ml-2 text-xs font-medium text-red-600">Overdue</span>}
                  </td>
                  <td className="px-4 py-2 text-amber-600 font-medium">{r.slip_no || '-'}</td>
                  <td className="px-4 py-2 text-slate-700">{r.customer_name || '-'}</td>
                  <td className="px-4 py-2 text-right font-semibold text-slate-800">{formatCurrency(r.security)}</td>
                  <td className="px-4 py-2 text-center">
                    <button onClick={() => onRefund(r)} className="text-xs px-3 py-1 rounded-lg font-medium bg-red-600 hover:bg-red-700 text-white">Refund</button>
                  </td>
                </tr>
              ))} />
          </section>
        </div>
      )}
    </div>
  )
}
