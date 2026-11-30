import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, ImageOff } from 'lucide-react'
import toast from 'react-hot-toast'
import { bridalAPI } from '../../api'
import LoadingSpinner from '../../components/common/LoadingSpinner'

const addDays = (dateStr, days) => {
  const d = new Date(dateStr)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().split('T')[0]
}
// Today in the shop's local time (toISOString alone would give yesterday before 05:30 IST)
const localToday = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0]
}
const fmtDate = (d) => {
  if (!d) return '—'
  const [y, m, day] = String(d).split('T')[0].split('-')
  return `${day}/${m}/${y}`
}
const norm = (s) => String(s || '').trim().toLowerCase()
const matchesWords = (text, query) => {
  const hay = text.toLowerCase()
  return query.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w))
}
const inp = "border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
const lbl = "block text-xs font-medium text-slate-700 mb-1"
const PAGE = 60

export default function SetAvailability() {
  const [sets, setSets] = useState([])
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [date, setDate] = useState(localToday())
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all') // all | available | booked
  const [limit, setLimit] = useState(PAGE)

  const load = async () => {
    setLoading(true); setFailed(false)
    try {
      const [inv, bk] = await Promise.all([bridalAPI.listInventory('set'), bridalAPI.listBookings()])
      setSets(inv.data.data || [])
      setBookings(bk.data.data || [])
    } catch {
      // Never show sets as available if the bookings could not be read
      setFailed(true); toast.error('Failed to load availability')
    } finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => { setLimit(PAGE) }, [date, category, search, status])

  if (loading) return <div className="flex items-center justify-center py-20"><LoadingSpinner size="lg" /></div>

  // Same rule as GET /bridal/bookings/availability: an active booking whose
  // pickup..return overlaps (function date - 1)..(function date + 1).
  const clashing = date
    ? bookings.filter(b => b.status === 'active' && b.pickup_date && b.return_date
        && b.pickup_date <= addDays(date, 1) && b.return_date >= addDays(date, -1))
    : []
  const byCode = {}
  clashing.forEach(b => { if (norm(b.set_code)) (byCode[norm(b.set_code)] ||= []).push(b) })
  const noCode = clashing.filter(b => !norm(b.set_code))

  const categories = [...new Set(sets.map(s => (s.category || '').trim()).filter(Boolean))].sort()
  const matched = sets
    .filter(s => !category || (s.category || '').trim() === category)
    .filter(s => matchesWords(`${s.code || ''} ${s.name} ${s.category || ''}`, search))
    .map(s => ({ ...s, clashes: byCode[norm(s.code)] || [] }))
  const bookedCount = matched.filter(s => s.clashes.length).length
  const shown = matched.filter(s => status === 'all' || (status === 'booked') === (s.clashes.length > 0))

  const tabs = [
    { key: 'all', label: 'All', count: matched.length },
    { key: 'available', label: 'Available', count: matched.length - bookedCount },
    { key: 'booked', label: 'Booked', count: bookedCount },
  ]

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800">Set Availability</h1>
          <p className="text-sm text-slate-500 mt-0.5">Pick a function date to see which bridal sets are free to book</p>
        </div>
        <button type="button" onClick={load} className="flex items-center gap-1.5 text-sm border border-slate-200 bg-white rounded-lg px-3 py-2 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><label className={lbl}>Function Date</label><input type="date" value={date} onChange={e => setDate(e.target.value)} className={inp} /></div>
          <div>
            <label className={lbl}>Category</label>
            <select value={category} onChange={e => setCategory(e.target.value)} className={inp}>
              <option value="">All categories</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div><label className={lbl}>Search</label><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Set name or code…" className={inp} /></div>
        </div>
        {date && !failed && (
          <div className="flex flex-wrap gap-2">
            {tabs.map(t => (
              <button key={t.key} type="button" onClick={() => setStatus(t.key)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${status === t.key ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-amber-50'}`}>
                {t.label} ({t.count})
              </button>
            ))}
          </div>
        )}
      </div>

      {failed ? (
        <p className="text-sm text-red-600">Could not load inventory and bookings. Press Refresh to try again.</p>
      ) : !date ? (
        <p className="text-sm text-slate-500">Select a function date.</p>
      ) : (
        <>
          {noCode.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800 space-y-1">
              <p><strong>Check manually:</strong> these bookings around {fmtDate(date)} have no set code, so they are not counted below.</p>
              {noCode.map(b => (
                <p key={b.id} className="text-xs">{b.customer_name || 'No name'} · {b.customized_set || b.set_name || 'No set details'} · {fmtDate(b.pickup_date)} to {fmtDate(b.return_date)}</p>
              ))}
            </div>
          )}

          {shown.length === 0 && <p className="text-sm text-slate-500">No sets found.</p>}

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {shown.slice(0, limit).map(s => {
              const booked = s.clashes.length > 0
              return (
                <div key={s.id} className={`bg-white rounded-xl shadow-sm border overflow-hidden flex flex-col ${booked ? 'border-red-300' : 'border-slate-200'}`}>
                  <div className="aspect-square bg-slate-100 flex items-center justify-center">
                    {s.image
                      ? <img src={s.image} alt={s.name} loading="lazy" className="w-full h-full object-cover" />
                      : <ImageOff className="h-8 w-8 text-slate-300" />}
                  </div>
                  <div className="p-3 flex flex-col gap-1.5 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-amber-700">{s.code || 'No code'}</span>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${booked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>{booked ? 'Booked' : 'Available'}</span>
                    </div>
                    <p className="text-sm text-slate-700">{s.name}</p>
                    <p className="text-xs text-slate-400">{s.category || '—'}{Number(s.rental_price) > 0 ? ` · ₹${Number(s.rental_price).toLocaleString('en-IN')}` : ''}</p>
                    {s.clashes.map(b => (
                      <div key={b.id} className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg px-2 py-1.5">
                        <p className="font-semibold">{b.customer_name || 'No name'}{b.mobile_no ? ` · ${b.mobile_no}` : ''}</p>
                        <p>{fmtDate(b.pickup_date)} to {fmtDate(b.return_date)}</p>
                        {b.function_date && <p className="text-red-500">Function: {fmtDate(b.function_date)}</p>}
                      </div>
                    ))}
                    {!booked && s.code && (
                      <Link to={`/daybook/bridal-bookings?code=${encodeURIComponent(s.code)}&date=${date}`}
                        className="mt-auto text-center text-sm font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-lg px-3 py-1.5">
                        Book this set
                      </Link>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {shown.length > limit && (
            <div className="text-center">
              <button type="button" onClick={() => setLimit(l => l + PAGE)} className="text-sm border border-slate-200 bg-white rounded-lg px-4 py-2 hover:bg-slate-50">
                Show more ({shown.length - limit} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
