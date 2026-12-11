import { useRef, useState } from 'react'
import { Mic, Square, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { productAPI } from '../../api'

// Tap, speak the product in Hinglish, tap again. Calls onFields(fields) to
// pre-fill the form — nothing is saved until the user reviews and saves.
export default function VoiceFill({ onFields }) {
  const [state, setState] = useState('idle') // idle | recording | working
  const [transcript, setTranscript] = useState('')
  const [missing, setMissing] = useState([])
  const rec = useRef(null)
  const chunks = useRef([])

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('This browser cannot record audio.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunks.current = []
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        const type = mr.mimeType || 'audio/webm'
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
        const blob = new Blob(chunks.current, { type })
        if (blob.size < 1000) { setState('idle'); toast.error('Recording was too short.'); return }
        setState('working')
        try {
          const fd = new FormData()
          fd.append('audio', blob, `voice.${ext}`)
          const { data } = await productAPI.voiceParse(fd)
          setTranscript(data.transcript || '')
          const f = data.fields || {}
          const labels = { name: 'Name', sku: 'SKU', barcode: 'Barcode', category_id: 'Category', unit_id: 'Unit', purchase_price: 'Purchase price', sale_price: 'Sale price', stock: 'Quantity' }
          const miss = Object.keys(labels).filter((k) => f[k] === undefined).map((k) => labels[k])
          setMissing([...miss, ...(data.unmatched || []).map((u) => `${u} not in your list`)])
          const n = Object.keys(f).length
          if (n) { onFields(data.fields); toast.success(`Filled ${n} field${n > 1 ? 's' : ''} — please check before saving`) }
          else toast.error("Couldn't find product details. Try again.")
        } catch (err) {
          toast.error(err?.response?.data?.message || 'Voice entry failed')
        } finally { setState('idle') }
      }
      rec.current = mr
      mr.start()
      setState('recording')
    } catch {
      toast.error('Microphone permission was denied.')
    }
  }
  const stop = () => rec.current?.state === 'recording' && rec.current.stop()

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={state === 'recording' ? stop : start} disabled={state === 'working'}
          className={`shrink-0 h-12 w-12 rounded-full flex items-center justify-center text-white shadow ${
            state === 'recording' ? 'bg-red-600 animate-pulse' : 'bg-amber-500 hover:bg-amber-600'} disabled:opacity-60`}
          aria-label={state === 'recording' ? 'Stop recording' : 'Start voice entry'}>
          {state === 'working' ? <Loader2 className="h-5 w-5 animate-spin" />
            : state === 'recording' ? <Square className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>
        <div className="text-sm">
          <p className="font-medium text-slate-800">
            {state === 'recording' ? 'Listening… tap to stop' : state === 'working' ? 'Understanding…' : 'Fill by voice'}
          </p>
          <p className="text-slate-500">Say: name, SKU, barcode, category, unit, purchase price, sale price, quantity</p>
        </div>
      </div>
      {transcript && <p className="mt-3 text-xs text-slate-600"><b>Heard:</b> {transcript}</p>}
      {transcript && missing.length > 0 && <p className="mt-1 text-xs text-amber-700"><b>Not filled:</b> {missing.join(', ')}</p>}
    </div>
  )
}
