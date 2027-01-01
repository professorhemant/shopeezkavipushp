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

const periodLabel = (period, groupBy) => {
  if (groupBy === 'month') return new Date(`${period}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
  return groupBy === 'week' ? `Week of ${formatDate(period)}` : formatDate(period)
}

export default function SalesReport() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [startDate, setStartDate] = useState(firstOfMonth)
  const [endDate, setEndDate] = useState(todayStr)
  const [groupBy, setGroupBy] = useState('day')
  const [summary, setSummary] = useState({ count: 0, total: 0, tax: 0 })

  const fetchReport = async () => {
    setLoading(true)
    try {
      const { data: d } = await reportAPI.getSales({ start_date: startDate, end_date: endDate, group_by: groupBy })
      const items = d.data || []
      const sum = (key) => items.reduce((s, i) => s + (i[key] || 0), 0)
      setData(items)
      setSummary({ count: sum('count'), total: sum('total'), tax: sum('tax') })
    } catch {
      toast.error('Failed to load sales report')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchReport() }, [startDate, endDate, groupBy])

  const exportSheets = () => {
    const row = (period, r) => ({
      Period: period, Invoices: r.count, 'Revenue (₹)': up(r.total), 'Taxable (₹)': up(r.taxable_amount), 'GST (₹)': up(r.tax), 'Discount (₹)': up(r.discount),
    })
    const sum = (key) => data.reduce((s, i) => s + (i[key] || 0), 0)
    return [{
      name: 'Sales',
      rows: [
        ...data.map((r) => row(periodLabel(r.period, groupBy), r)),
        row('Total', { ...summary, taxable_amount: sum('taxable_amount'), discount: sum('discount') }),
      ],
    }]
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Sales Report</h1>
          <p className="text-sm text-slate-500 mt-0.5">Sales analysis for the selected period</p>
        </div>
        <ExportButton fileName={`sales_report_${startDate}_to_${endDate}`} sheets={exportSheets} disabled={loading || !data.length} />
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100">
        <div className="flex flex-wrap gap-3 items-center">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
          <span className="text-slate-400 text-sm">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500">
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {[
          { label: 'Total Invoices', value: summary.count, color: 'text-slate-800' },
          { label: 'Total Revenue', value: formatCurrency(summary.total), color: 'text-amber-600' },
          { label: 'Total GST', value: formatCurrency(summary.tax), color: 'text-green-600' },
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
                  <th className="px-4 py-3 text-left">Period</th>
                  <th className="px-4 py-3 text-right">Invoices</th>
                  <th className="px-4 py-3 text-right">Revenue</th>
                  <th className="px-4 py-3 text-right">Taxable</th>
                  <th className="px-4 py-3 text-right">GST</th>
                  <th className="px-4 py-3 text-right">Discount</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row, i) => (
                  <tr key={i} className="border-b hover:bg-slate-50">
                    <td className="px-4 py-3 text-slate-800 font-medium">{periodLabel(row.period, groupBy)}</td>
                    <td className="px-4 py-3 text-right text-slate-600">{row.count}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800">{formatCurrency(row.total)}</td>
                    <td className="px-4 py-3 text-right text-slate-600">{formatCurrency(row.taxable_amount)}</td>
                    <td className="px-4 py-3 text-right text-green-700">{formatCurrency(row.tax)}</td>
                    <td className="px-4 py-3 text-right text-orange-600">{formatCurrency(row.discount || 0)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-semibold">
                <tr>
                  <td className="px-4 py-3 text-slate-800">Total</td>
                  <td className="px-4 py-3 text-right text-slate-800">{summary.count}</td>
                  <td className="px-4 py-3 text-right text-slate-800">{formatCurrency(summary.total)}</td>
                  <td className="px-4 py-3 text-right text-slate-800">{formatCurrency(summary.total - summary.tax)}</td>
                  <td className="px-4 py-3 text-right text-slate-800">{formatCurrency(summary.tax)}</td>
                  <td className="px-4 py-3 text-right text-slate-800">-</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
