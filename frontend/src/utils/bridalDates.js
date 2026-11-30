// Shared by the Set Availability and Booked Sets pages
export const addDays = (dateStr, days) => {
  const d = new Date(dateStr)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().split('T')[0]
}
// Today in the shop's local time (toISOString alone would give yesterday before 05:30 IST)
export const localToday = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0]
}
export const fmtDate = (d) => {
  if (!d) return '—'
  const [y, m, day] = String(d).split('T')[0].split('-')
  return `${day}/${m}/${y}`
}
export const norm = (s) => String(s || '').trim().toLowerCase()
export const matchesWords = (text, query) => {
  const hay = String(text || '').toLowerCase()
  return query.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w))
}
// Same rule as GET /bridal/bookings/availability: an active booking whose
// pickup..return overlaps (function date - 1)..(function date + 1).
export const clashes = (b, date) => b.status === 'active' && !!b.pickup_date && !!b.return_date
  && b.pickup_date <= addDays(date, 1) && b.return_date >= addDays(date, -1)
// First function date on or after `from` that none of these bookings clash with
export const nextFreeDate = (bookings, from) => {
  let date = from
  let hit = bookings.find(b => clashes(b, date))
  while (hit) {
    date = addDays(hit.return_date, 2)
    hit = bookings.find(b => clashes(b, date))
  }
  return date
}
