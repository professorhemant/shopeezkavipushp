import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import toast from 'react-hot-toast'
import { reportAPI } from '../../api'
import { formatCurrency, formatDate, localDate } from '../../utils/formatters'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ExportButton from '../../components/common/ExportButton'
import { up } from '../../utils/money'

const today = new Date()
const firstOfMonth = localDate(new Date(today.getFullYear(), today.getMonth(), 1))
const todayStr = localDate(today)

export default function PurchaseReport() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [startDate, setStartDate] = useState(firstOfMonth)
  const [endDate, setEndDate] = useState(todayStr)
  const [summary, setSummary] = useState({ count: 0, total: 0, paid: 0 })

  const fetchReport = async () => {
    setLoading(true)
    try {
      const { data: d } = await reportAPI.getPurchases({ start_date: startDate, end_date: endDate })
      const items = d.data || []
      const sum = (key) => items.reduce((s, i) => s + (i[key] || 0), 0)
      setData(items)
      setSummary({ count: sum('count'), total: sum('total'), paid: sum('paid') })
    } catch {
      toast.error('Failed to load purchase report')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchReport() }, [startDate, endDate])

  const exportSheets = () => {
    const row = (date, r) => ({ 'Bill Date': date, Bills: r.count, 'Total (₹)': up(r.total), 'Paid (₹)': up(r.paid), 'Balance (₹)': up(r.balance) })
    return [{
      name: 'Purchases',
      rows: [
        ...data.map((r) => row(formatDate(r.period), r)),
        row('Total', { ...summary, balance: data.reduce((s, i) => s + (i.balance || 0), 0) }),
      ],
    }]
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Purchase Report</h1>
          <p className="text-sm text-slate-500 mt-0.5">Purchase analysis for the selected period</p>
        </div>
        <ExportButton fileName={`purchase_report_${startDate}_to_${endDate}`} sheets={exportSheets} disabled={loading || !data.length} />
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100">
        <div className="flex flex-wrap gap-3 items-center">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
          <span className="text-slate-400 text-sm">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {[
          { label: 'Total Bills', value: summary.count, color: 'text-slate-800' },
          { label: 'Total Amount', value: formatCurrency(summary.total), color: 'text-amber-600' },
          { label: 'Total Paid', value: formatCurrency(summary.paid), color: 'text-green-600' },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-xl p-4 shadow-sm border border-slate-100">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className={`text-xl font-bold mt-1 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16"><LoadingSpinner size="lg" /></div>
        ) : data.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <FileText className="h-12 w-12 mb-3 text-slate-300" />
            <p className="text-base font-medium text-slate-500">No data for selected period</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Bill Date</th>
                  <th className="px-4 py-3 text-right">Bills</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row, i) => (
                  <tr key={i} className="border-b hover:bg-slate-50">
                    <td className="px-4 py-3 text-slate-800 font-medium">{formatDate(row.period)}</td>
                    <td className="px-4 py-3 text-right text-slate-600">{row.count}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800">{formatCurrency(row.total)}</td>
                    <td className="px-4 py-3 text-right text-green-700">{formatCurrency(row.paid)}</td>
                    <td className="px-4 py-3 text-right text-red-600">{formatCurrency(row.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
