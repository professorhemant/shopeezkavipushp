import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, ImageOff, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { bridalAPI } from '../../api'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import { addDays, localToday, fmtDate, norm, matchesWords, clashes, nextFreeDate } from '../../utils/bridalDates'

const inp = "border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"

export default function BookedSets() {
  const [sets, setSets] = useState([])
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [search, setSearch] = useState('')

  const load = async () => {
    setLoading(true); setFailed(false)
    try {
      const [inv, bk] = await Promise.all([bridalAPI.listInventory('set'), bridalAPI.listBookings()])
      setSets(inv.data.data || [])
      setBookings(bk.data.data || [])
    } catch { setFailed(true); toast.error('Failed to load bookings') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  if (loading) return <div className="flex items-center justify-center py-20"><LoadingSpinner size="lg" /></div>

  const today = localToday()
  const active = bookings.filter(b => b.status === 'active')
  // Past their return date but never marked returned: the set may not be back
  const overdue = active.filter(b => b.return_date && b.return_date < today)
    .sort((a, b) => a.return_date.localeCompare(b.return_date))
  const current = active.filter(b => b.pickup_date && b.return_date && b.return_date >= today)
  const undated = active.filter(b => !b.pickup_date || !b.return_date)

  // One row per set code; bookings without a code each get their own row
  const groups = {}
  current.forEach(b => { (groups[norm(b.set_code) || `id:${b.id}`] ||= []).push(b) })
  const invByCode = Object.fromEntries(sets.filter(s => norm(s.code)).map(s => [norm(s.code), s]))

  const rows = Object.entries(groups).map(([key, list]) => {
    list.sort((a, b) => a.pickup_date.localeCompare(b.pickup_date))
    const set = invByCode[key]
    const code = (set?.code || list[0].set_code || '').trim()
    return {
      key, code, list,
      name: set?.name || list[0].set_name || list[0].customized_set || 'No set details',
      image: set?.image || list[0].set_image,
      outNow: list.some(b => b.pickup_date <= today),
      freeFrom: code ? nextFreeDate(list, today) : null,
      overdue: overdue.some(b => code && norm(b.set_code) === norm(code)),
    }
  })
    .filter(r => matchesWords(`${r.code} ${r.name} ${r.list.map(b => `${b.customer_name || ''} ${b.mobile_no || ''}`).join(' ')}`, search))
    .sort((a, b) => a.list[0].pickup_date.localeCompare(b.list[0].pickup_date))

  // Also say how long the set stays free before its following booking
  const freeText = (r) => {
    const next = r.list.find(b => addDays(b.pickup_date, -2) >= r.freeFrom)
    const until = next ? `up to ${fmtDate(addDays(next.pickup_date, -2))}` : ''
    return r.freeFrom === today
      ? { main: 'Free now', note: until && `for functions ${until}` }
      : { main: fmtDate(r.freeFrom), note: `first free function date${until && `, free ${until}`}` }
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800">Booked Sets</h1>
          <p className="text-sm text-slate-500 mt-0.5">Current and upcoming bookings, and when each set is free to book again</p>
        </div>
        <button type="button" onClick={load} className="flex items-center gap-1.5 text-sm border border-slate-200 bg-white rounded-lg px-3 py-2 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by set code, set name, customer or mobile…" className={`${inp} bg-white`} />

      {failed ? (
        <p className="text-sm text-red-600">Could not load bookings. Press Refresh to try again.</p>
      ) : (
        <>
          {overdue.length > 0 && (
            <details className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-800">
              <summary className="cursor-pointer font-semibold">
                <AlertTriangle className="inline h-4 w-4 mr-1.5 -mt-0.5" />
                {overdue.length} booking{overdue.length === 1 ? ' is' : 's are'} past the return date and not marked returned
              </summary>
              <div className="mt-2 space-y-1">
                {overdue.map(b => (
                  <p key={b.id} className="text-xs"><strong>{b.set_code || b.customized_set || 'No code'}</strong> · {b.customer_name || 'No name'}{b.mobile_no ? ` · ${b.mobile_no}` : ''} · due {fmtDate(b.return_date)}</p>
                ))}
              </div>
            </details>
          )}

          {undated.length > 0 && (
            <p className="text-xs text-amber-700">{undated.length} active booking{undated.length === 1 ? ' has' : 's have'} no pickup or return date and {undated.length === 1 ? 'is' : 'are'} not listed. Check Saved Booking.</p>
          )}

          <p className="text-sm text-slate-500">{rows.length} booked set{rows.length === 1 ? '' : 's'}, earliest pickup first</p>

          {rows.length === 0 && <p className="text-sm text-slate-500">No current or upcoming bookings found.</p>}

          <div className="space-y-3">
            {rows.map(r => {
              const free = r.freeFrom && freeText(r)
              return (
                <div key={r.key} className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 flex flex-col md:flex-row gap-3">
                  <div className="flex gap-3 md:w-64 shrink-0">
                    <div className="h-20 w-20 shrink-0 rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center">
                      {r.image
                        ? <img src={r.image} alt={r.name} loading="lazy" className="w-full h-full object-cover" />
                        : <ImageOff className="h-6 w-6 text-slate-300" />}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-amber-700">{r.code || 'No code'}</p>
                      <p className="text-sm text-slate-700">{r.name}</p>
                      <span className={`inline-block mt-1 text-xs font-semibold px-2 py-0.5 rounded-full ${r.outNow ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>{r.outNow ? 'Out now' : 'Upcoming'}</span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Booked period</p>
                    {r.list.map(b => (
                      <div key={b.id} className="text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                        <p className="font-semibold text-slate-800">{fmtDate(b.pickup_date)} to {fmtDate(b.return_date)}</p>
                        <p className="text-xs text-slate-500">
                          {b.customer_name || 'No name'}{b.mobile_no ? ` · ${b.mobile_no}` : ''}{b.function_date ? ` · Function ${fmtDate(b.function_date)}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="md:w-48 shrink-0 space-y-1">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Free to book</p>
                    {free ? (
                      <>
                        <p className="text-base font-bold text-green-700">{free.main}</p>
                        {free.note && <p className="text-xs text-slate-500">{free.note}</p>}
                        {r.overdue && <p className="text-xs text-red-600">An earlier booking is not marked returned</p>}
                        <Link to={`/daybook/bridal-bookings?code=${encodeURIComponent(r.code)}&date=${r.freeFrom}`}
                          className="inline-block mt-1 text-sm font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-lg px-3 py-1.5">
                          Book this set
                        </Link>
                      </>
                    ) : <p className="text-xs text-amber-700">No set code, check manually</p>}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
