import { useEffect, useState } from 'react'
import { TrendingUp, TrendingDown, IndianRupee, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { accountingAPI } from '../../api'
import { formatCurrency } from '../../utils/formatters'
import LoadingSpinner from '../../components/common/LoadingSpinner'

const today = new Date()
const todayStr = today.toISOString().split('T')[0]

// Indian Financial Year: Apr 1 – Mar 31
const getFY = (offset = 0) => {
  const yr = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1
  const start = yr - offset
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` }
}
const thisCalYear = { from: `${today.getFullYear()}-01-01`, to: `${today.getFullYear()}-12-31` }

const PRESETS = [
  { label: 'This FY', ...getFY(0) },
  { label: 'Last FY', ...getFY(1) },
  { label: `CY ${today.getFullYear()}`, ...thisCalYear },
  { label: 'This Month', from: new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0], to: todayStr },
]

export default function ProfitLoss() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const thisFY = getFY(0)
  const [startDate, setStartDate] = useState(thisFY.from)
  const [endDate, setEndDate] = useState(thisFY.to)
  const [assumed, setAssumed] = useState('')

  const fetchData = async () => {
    setLoading(true)
    try {
      const { data: d } = await accountingAPI.getProfitLoss({ start_date: startDate, end_date: endDate, monthly: 1, ...(Number(assumed) > 0 ? { assumed_cost_pct: Number(assumed) } : {}) })
      setData(d)
    } catch {
      toast.error('Failed to load P&L report')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(fetchData, assumed === '' ? 0 : 500)
    return () => clearTimeout(t)
  }, [startDate, endDate, assumed])

  const revenue = data?.revenue || 0
  const cogs = data?.cogs || 0
  const grossProfit = data?.gross_profit || 0
  const expenses = data?.total_expenses || 0
  const netProfit = data?.net_profit || 0
  const rd = data?.revenue_detail || {}
  const cd = data?.cogs_detail || {}
  const ed = data?.expenses_detail || {}
  const missingCost = data && cd.cost_coverage_pct < 90 && !(cd.assumed_cost_pct > 0)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Profit & Loss</h1>
          <p className="text-sm text-slate-500 mt-0.5">Income statement for the selected period</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button key={p.label} onClick={() => { setStartDate(p.from); setEndDate(p.to) }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${startDate === p.from && endDate === p.to ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200 hover:border-amber-400'}`}>
                {p.label}
              </button>
            ))}
          </div>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
          <span className="text-slate-400 text-sm">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-32"><LoadingSpinner size="lg" /></div>
      ) : (
        <div className="space-y-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Revenue', value: formatCurrency(revenue), icon: TrendingUp, color: 'text-amber-600', bg: 'bg-amber-50' },
              { label: 'Cost of Goods', value: formatCurrency(cogs), icon: TrendingDown, color: 'text-orange-600', bg: 'bg-orange-50' },
              { label: 'Gross Profit', value: formatCurrency(grossProfit), icon: IndianRupee, color: 'text-green-600', bg: 'bg-green-50' },
              { label: 'Net Profit', value: formatCurrency(netProfit), icon: IndianRupee, color: netProfit >= 0 ? 'text-green-600' : 'text-red-600', bg: netProfit >= 0 ? 'bg-green-50' : 'bg-red-50' },
            ].map((s) => (
              <div key={s.label} className="bg-white rounded-xl p-4 shadow-sm border border-slate-100">
                <div className={`w-8 h-8 rounded-lg ${s.bg} flex items-center justify-center mb-3`}>
                  <s.icon className={`h-4 w-4 ${s.color}`} />
                </div>
                <p className="text-xs text-slate-500">{s.label}</p>
                <p className={`text-base sm:text-xl font-bold mt-1 break-words ${s.color}`}>{s.value}</p>
              </div>
            ))}
          </div>

          {missingCost && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-sm text-amber-900 flex gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-semibold">Profit is overstated: cost price is missing for {100 - cd.cost_coverage_pct}% of items sold</p>
                <p className="mt-0.5">Only {cd.items_with_cost} of {cd.items_sold} items sold have a purchase price, so most of the cost of goods is counted as zero. Add purchase prices to your products, or enter an assumed cost % below to see an estimate.</p>
              </div>
            </div>
          )}

          <div className="bg-white rounded-xl shadow-sm border border-slate-100 px-4 py-3 flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-700">Assume cost of goods as</label>
            <input type="number" min="0" max="100" value={assumed} onChange={(e) => setAssumed(e.target.value)} placeholder="e.g. 60"
              className="w-24 border border-slate-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500" />
            <span className="text-sm text-slate-500">% of selling price for items with no purchase price. Left blank, nothing is guessed.</span>
          </div>

          {/* Detailed P&L */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-800">Income Statement</h2>
              <p className="text-xs text-slate-500 mt-0.5">Retail sales exclude GST. Bridal rental is counted on cash received, less deposits returned.</p>
            </div>
            <div className="divide-y divide-slate-50">
              {[
                { label: 'Retail sales (excl. GST)', value: rd.retail_sales, note: `${rd.retail_invoices || 0} invoices` },
                { label: 'Bridal rental received', value: rd.rental_received, note: `bookings ${formatCurrency(rd.rental_bookings)} + dispatch ${formatCurrency(rd.rental_dispatch)}` },
                { label: 'Less: security deposits returned', value: -(rd.security_refunded || 0), indent: true },
                { label: 'Total revenue', value: revenue, bold: true },
                { label: cd.estimated > 0 ? 'Less: cost of goods (known + estimated)' : 'Less: cost of goods sold', value: -cogs, indent: true, note: `cost known for ${cd.cost_coverage_pct ?? 0}% of items sold` },
                { label: 'Gross profit', value: grossProfit, bold: true },
                ...(ed.by_category || []).map((c) => ({ label: `Less: ${c.name}`, value: -c.amount, indent: true })),
                { label: 'Less: staff salaries, advances and incentives', value: -(ed.staff_pay || 0), indent: true },
                ...(ed.depreciation > 0 ? [{ label: 'Less: depreciation', value: -ed.depreciation, indent: true }] : []),
                { label: 'Net profit / (loss)', value: netProfit, bold: true },
              ].map((row, i) => (
                <div key={i} className={`flex items-center justify-between gap-3 px-4 sm:px-6 py-3 ${row.bold ? 'bg-slate-50' : ''}`}>
                  <div className={row.indent ? 'pl-4' : ''}>
                    <p className={`text-sm ${row.bold ? 'font-bold text-slate-800' : row.indent ? 'text-slate-500' : 'font-medium text-slate-800'}`}>{row.label}</p>
                    {row.note && <p className="text-xs text-slate-400">{row.note}</p>}
                  </div>
                  <span className={`text-sm shrink-0 ${row.bold ? 'font-bold' : 'font-medium'} ${row.value >= 0 ? 'text-slate-800' : 'text-red-600'}`}>
                    {formatCurrency(Math.abs(row.value || 0))}{row.value < 0 ? ' (Dr)' : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Month by month */}
          {data?.months?.length > 1 && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-x-auto">
              <div className="px-6 py-4 border-b border-slate-100"><h2 className="text-base font-semibold text-slate-800">Month by month</h2></div>
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-slate-500 text-right">
                  <th className="text-left px-6 py-2 font-medium">Month</th><th className="px-3 py-2 font-medium">Revenue</th>
                  <th className="px-3 py-2 font-medium">Cost of goods</th><th className="px-3 py-2 font-medium">Expenses</th><th className="px-6 py-2 font-medium">Net profit</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-50">
                  {data.months.map((m) => (
                    <tr key={m.month} className="text-right">
                      <td className="text-left px-6 py-2 text-slate-700">{new Date(`${m.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</td>
                      <td className="px-3 py-2">{formatCurrency(m.revenue)}</td>
                      <td className="px-3 py-2">{formatCurrency(m.cogs)}</td>
                      <td className="px-3 py-2">{formatCurrency(m.expenses)}</td>
                      <td className={`px-6 py-2 font-medium ${m.net_profit >= 0 ? 'text-slate-800' : 'text-red-600'}`}>{formatCurrency(m.net_profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
