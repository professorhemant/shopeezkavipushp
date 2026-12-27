import { useEffect, useState } from 'react'
import { dayBookAPI } from '../../api'
import { formatCurrency, formatDate } from '../../utils/formatters'

// Local calendar date (toISOString would still be yesterday early in the morning in India)
const localDate = (addDays = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + addDays)
  return d.toLocaleDateString('en-CA')
}
const input = 'border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400'

/** How much security must be refunded for sets due back between two dates. */
export default function SecurityDuePanel({ refreshKey, onRefund }) {
  const [from, setFrom] = useState(localDate())
  const [to, setTo] = useState(localDate(7))
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const wrongOrder = Boolean(from && to && from > to)

  useEffect(() => {
    if (!from || !to || wrongOrder) return undefined
    let current = true
    setError('')
    dayBookAPI.getSecurityDue(from, to)
      .then((res) => { if (current) setData(res.data.data) })
      .catch(() => { if (current) { setData(null); setError('Could not load the security to be refunded') } })
    return () => { current = false }
  }, [from, to, wrongOrder, refreshKey])

  const today = localDate()
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
      <div className="px-4 py-3 border-b bg-red-50 border-red-100 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-red-800">Security to be Refunded</h3>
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
        <>
          <div className="px-4 py-3 flex flex-wrap gap-x-8 gap-y-2 border-b">
            <div>
              <p className="text-xs text-slate-500">Still to refund</p>
              <p className="text-xl font-bold text-red-700">{formatCurrency(data.to_refund)}</p>
              <p className="text-xs text-slate-400">{data.to_refund_count} {data.to_refund_count === 1 ? 'customer' : 'customers'}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Already refunded</p>
              <p className="text-xl font-bold text-green-700">{formatCurrency(data.refunded)}</p>
              <p className="text-xs text-slate-400">{data.refunded_count} {data.refunded_count === 1 ? 'customer' : 'customers'}</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2 text-left">Return Date</th>
                  <th className="px-4 py-2 text-left">Slip No.</th>
                  <th className="px-4 py-2 text-left">Customer</th>
                  <th className="px-4 py-2 text-right">Security</th>
                  <th className="px-4 py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.length === 0 ? (
                  <tr><td colSpan={5} className="text-center px-4 py-5 text-slate-400 text-xs">
                    No security due in these dates. Enter the security amount and return date in Bridal Dispatch to see it here.
                  </td></tr>
                ) : data.rows.map((r) => (
                  <tr key={r.id} className="border-b hover:bg-slate-50">
                    <td className="px-4 py-2 text-slate-700 whitespace-nowrap">
                      {formatDate(r.return_date)}
                      {!r.refunded_on && r.return_date < today && <span className="ml-2 text-xs font-medium text-red-600">Overdue</span>}
                    </td>
                    <td className="px-4 py-2 text-amber-600 font-medium">{r.slip_no || '-'}</td>
                    <td className="px-4 py-2 text-slate-700">{r.customer_name || '-'}</td>
                    <td className="px-4 py-2 text-right font-semibold text-slate-800">{formatCurrency(r.security)}</td>
                    <td className="px-4 py-2 text-center whitespace-nowrap">
                      {r.refunded_on ? (
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">
                          Refunded {r.refunded !== r.security ? `${formatCurrency(r.refunded)} ` : ''}on {formatDate(r.refunded_on)}
                        </span>
                      ) : (
                        <button onClick={() => onRefund(r)} className="text-xs px-3 py-1 rounded-lg font-medium bg-red-600 hover:bg-red-700 text-white">Refund</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
