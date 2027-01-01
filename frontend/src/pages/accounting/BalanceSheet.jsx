import { useEffect, useState, useCallback } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle } from 'lucide-react'
import { accountingAPI } from '../../api'
import { formatCurrency } from '../../utils/formatters'
import LoadingSpinner from '../../components/common/LoadingSpinner'

const todayStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]
const FIELDS = [
  { key: 'bank_balance', label: 'Bank balance (all accounts)' },
  { key: 'other_assets', label: 'Other assets' },
  { key: 'loans', label: 'Loans taken' },
  { key: 'other_liabilities', label: 'Other liabilities' },
  { key: 'capital', label: "Owner's capital put into the business" },
  { key: 'drawings', label: 'Owner withdrawals (drawings)' },
]
const inp = 'border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500'

function Line({ label, value, note, bold, tone = 'text-slate-800' }) {
  return (
    <div className={`flex items-start justify-between gap-3 py-2 ${bold ? 'border-t border-slate-200 mt-1' : 'border-b border-slate-50'}`}>
      <div>
        <p className={`text-sm ${bold ? 'font-bold text-slate-800' : 'text-slate-600'}`}>{label}</p>
        {note && <p className="text-xs text-slate-400">{note}</p>}
      </div>
      <span className={`text-sm shrink-0 ${bold ? 'font-bold' : 'font-medium'} ${tone}`}>{formatCurrency(value || 0)}</span>
    </div>
  )
}

export default function BalanceSheet() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [asOfDate, setAsOfDate] = useState(todayStr)
  const [assumed, setAssumed] = useState('')
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    accountingAPI.getBalanceSheet({ as_of: asOfDate, ...(Number(assumed) > 0 ? { assumed_cost_pct: Number(assumed) } : {}) })
      .then(({ data: d }) => {
        const bs = d.data || d
        setData(bs)
        setForm((f) => f || Object.fromEntries([...FIELDS.map((x) => [x.key, bs.inputs?.[x.key] || '']), ['books_start', bs.inputs?.books_start || bs.equity?.books_start || '']]))
      })
      .catch(() => toast.error('Failed to load balance sheet'))
      .finally(() => setLoading(false))
  }, [asOfDate, assumed])

  useEffect(() => {
    const t = setTimeout(load, assumed === '' ? 0 : 500)
    return () => clearTimeout(t)
  }, [load, assumed])

  const save = async () => {
    setSaving(true)
    try {
      await accountingAPI.saveBalanceSheetInputs(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, k === 'books_start' ? v : Number(v) || 0])))
      toast.success('Saved')
      load()
    } catch (e) { toast.error(e.response?.data?.message || 'Could not save') }
    finally { setSaving(false) }
  }

  const eq = data?.equity || {}
  const lowStockCost = data && data.stock_cost_coverage_pct < 90 && !(data.assumed_cost_pct > 0)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Balance Sheet</h1>
          <p className="text-sm text-slate-500 mt-0.5">What the business owns and owes</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-600">As of:</label>
          <input type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 text-sm" />
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center py-32"><LoadingSpinner size="lg" /></div>
      ) : data && (
        <>
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-900 space-y-1">
            <p>Customer balances, stock, supplier balances and booking advances show as they stand <strong>today</strong>. Cash is the Day Book closing on or before the chosen date.</p>
            {lowStockCost && (
              <p className="flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" /> Stock is valued only where a purchase price is saved ({data.stock_cost_coverage_pct}% of items in stock), so stock is understated.</p>
            )}
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-100 px-4 py-3 flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-700">Estimate stock without a purchase price at</label>
            <input type="number" min="0" max="100" value={assumed} onChange={(e) => setAssumed(e.target.value)} placeholder="e.g. 60"
              className="w-24 border border-slate-200 rounded-lg px-3 py-1.5 text-sm" />
            <span className="text-sm text-slate-500">% of selling price. Blank means no estimate.</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-6">
              <h2 className="text-base font-bold text-slate-800 border-b pb-2 mb-2 uppercase tracking-wide">Assets</h2>
              {data.assets.map((a) => <Line key={a.key} label={a.label} value={a.value} note={a.note} />)}
              <Line label="TOTAL ASSETS" value={data.total_assets} bold tone="text-amber-700" />
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-6">
              <h2 className="text-base font-bold text-slate-800 border-b pb-2 mb-2 uppercase tracking-wide">Liabilities & Equity</h2>
              {data.liabilities.map((a) => <Line key={a.key} label={a.label} value={a.value} note={a.note} />)}
              <Line label="Total liabilities" value={data.total_liabilities} bold tone="text-red-600" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mt-4 mb-1">Owner's equity</p>
              <Line label="Capital put in" value={eq.capital} note={eq.capital ? 'entered by you' : 'not entered'} />
              <Line label="Profit since books start" value={eq.profit_since_start} note={`from ${eq.books_start} (see Profit & Loss)`} tone={eq.profit_since_start >= 0 ? 'text-slate-800' : 'text-red-600'} />
              <Line label="Less: owner withdrawals" value={-(eq.drawings || 0)} note={eq.drawings ? 'entered by you' : 'not entered'} />
              <Line label="Not yet explained" value={eq.unexplained} note="Balancing figure. It shrinks as you enter the figures below." tone={Math.abs(eq.unexplained) < 1 ? 'text-green-700' : 'text-amber-700'} />
              <Line label="Total equity" value={eq.total} bold />
              <Line label="TOTAL LIABILITIES & EQUITY" value={data.total_liabilities_equity} bold tone="text-amber-700" />
            </div>
          </div>

          {form && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-6">
              <h2 className="text-base font-semibold text-slate-800">Figures only you can enter</h2>
              <p className="text-sm text-slate-500 mt-0.5 mb-4">The software can't see your bank account or loans. Enter them, and the "Not yet explained" amount reduces.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="block text-xs font-medium text-slate-700 mb-1">{f.label}</label>
                    <input type="number" step="any" data-money min="0" value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className={inp} placeholder="0" />
                  </div>
                ))}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Count profit from</label>
                  <input type="date" value={form.books_start || ''} onChange={(e) => setForm({ ...form, books_start: e.target.value })} className={inp} />
                </div>
              </div>
              <button onClick={save} disabled={saving} className="mt-4 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg px-4 py-2">
                {saving ? 'Saving…' : 'Save figures'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
