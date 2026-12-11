import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, XCircle } from 'lucide-react'
import api from '../../api'

// Shows only when the Instagram DM bot's access token needs attention.
// Healthy token => renders nothing.
export default function InstagramTokenBanner({ hideLink = false }) {
  const [t, setT] = useState(null)

  useEffect(() => {
    let alive = true
    api.get('/instagram/token-status')
      .then((r) => { if (alive) setT(r.data?.token || null) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  if (!t || !t.configured) return null

  const broken = t.valid === false
  const expiring = t.days_left !== null && t.days_left <= 14
  const failing = !!t.last_error
  if (!broken && !expiring && !failing) return null

  const Icon = broken ? XCircle : AlertTriangle
  const tone = broken
    ? 'bg-red-50 border-red-200 text-red-800'
    : 'bg-amber-50 border-amber-200 text-amber-800'

  let title, body
  if (broken) {
    title = 'Instagram chatbot is OFF: its access token was rejected'
    body = 'Customers messaging on Instagram are getting no reply and no numbers are being saved. A new access token must be generated in the Meta developer app and pasted into Railway as IG_ACCESS_TOKEN.'
  } else if (expiring) {
    title = `Instagram chatbot token expires in ${Math.max(t.days_left, 0)} day${t.days_left === 1 ? '' : 's'}`
    body = 'Automatic renewal is not working. Generate a new access token in the Meta developer app and paste it into Railway as IG_ACCESS_TOKEN.'
  } else {
    title = 'Instagram chatbot could not renew its token'
    body = 'It will retry automatically. If this stays for a day or two, generate a new token in the Meta developer app.'
  }

  return (
    <div className={`flex items-start gap-3 border rounded-xl px-4 py-3 ${tone}`} role="alert">
      <Icon className="h-5 w-5 shrink-0 mt-0.5" />
      <div className="text-sm">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5">{body}</p>
        {!hideLink && <Link to="/instagram-leads" className="underline mt-1 inline-block">Open Instagram Leads</Link>}
      </div>
    </div>
  )
}
