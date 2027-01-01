import { useState } from 'react'
import { Download } from 'lucide-react'
import toast from 'react-hot-toast'
import { exportExcel } from '../../utils/exportExcel'

/** sheets() is called on click and returns [{ name, rows }], rows being objects keyed by column heading. */
export default function ExportButton({ fileName, sheets, disabled }) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await exportExcel(fileName, sheets())
      toast.success('Excel file downloaded')
    } catch {
      toast.error('Export failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button onClick={run} disabled={disabled || busy}
      className="bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-slate-700 px-4 py-2 rounded-lg text-sm flex items-center gap-2">
      <Download className="h-4 w-4" /> {busy ? 'Exporting...' : 'Export Excel'}
    </button>
  )
}
