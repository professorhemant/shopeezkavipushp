import { useEffect, useMemo, useState, useCallback } from 'react'
import { Plus, Send, Check, Pencil, Trash2, X, RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'
import { taskAPI } from '../../api'
import LoadingSpinner from '../../components/common/LoadingSpinner'

const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]
const fmtDate = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')
const fmtTime = (t) => {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const PRIORITY = { high: 'High', normal: 'Normal', low: 'Low' }
const PRIORITY_CLS = { high: 'bg-red-100 text-red-700', normal: 'bg-slate-100 text-slate-600', low: 'bg-blue-50 text-blue-600' }
const inp = 'border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500'
const lbl = 'block text-xs font-medium text-slate-700 mb-1'
const EMPTY = { employee_id: '', title: '', description: '', due_date: '', due_time: '', priority: 'normal' }

// Indian mobile -> international digits for wa.me, or null if it doesn't look like a number
const waNumber = (phone) => {
  const d = String(phone || '').replace(/\D/g, '')
  if (d.length === 10) return `91${d}`
  if (d.length === 11 && d.startsWith('0')) return `91${d.slice(1)}`
  if (d.length === 12 && d.startsWith('91')) return d
  return null
}
const when = (t) => [t.due_date && fmtDate(t.due_date), t.due_time && fmtTime(t.due_time)].filter(Boolean).join(' ')
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'there'

const oneMessage = (emp, t) => [
  `Hello ${first(emp.name)},`,
  `You have a new task from Kavipushp:`,
  ``,
  `*${t.title}*`,
  ...(t.description ? [t.description] : []),
  ...(when(t) ? [`Due: ${when(t)}`] : []),
  ...(t.priority === 'high' ? [`Priority: HIGH`] : []),
  ``,
  `Please reply "Done" when it is finished.`,
].join('\n')

const listMessage = (emp, tasks) => [
  `Hello ${first(emp.name)},`,
  `Your pending tasks (${tasks.length}):`,
  ``,
  ...tasks.flatMap((t, i) => [
    `${i + 1}. *${t.title}*${t.priority === 'high' ? ' (HIGH)' : ''}`,
    ...(t.description ? [`   ${t.description}`] : []),
    ...(when(t) ? [`   Due: ${when(t)}`] : []),
  ]),
  ``,
  `Please reply "Done 1", "Done 2"... as you finish each one.`,
].join('\n')

export default function Tasks() {
  const [employees, setEmployees] = useState([])
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [empFilter, setEmpFilter] = useState('')
  const [view, setView] = useState('open')
  const [form, setForm] = useState(null) // null = closed; {id?, ...fields}
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const [e, t] = await Promise.all([taskAPI.employees(), taskAPI.list({})])
      setEmployees(e.data.data || [])
      setTasks(t.data.data || [])
      setFailed(false)
    } catch { setFailed(true); toast.error('Failed to load tasks') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const empById = useMemo(() => Object.fromEntries(employees.map((e) => [e.id, e])), [employees])
  const today = localToday()
  const isOverdue = (t) => t.status === 'pending' && t.due_date && t.due_date < today

  const shown = tasks
    .filter((t) => !empFilter || t.employee_id === empFilter)
    .filter((t) => (view === 'open' ? t.status === 'pending' : view === 'done' ? t.status === 'done' : true))
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))

  const openByEmp = (id) => tasks.filter((t) => t.employee_id === id && t.status === 'pending')

  // Opens WhatsApp with the message ready; the owner presses send there.
  const sendWhatsApp = async (emp, text, ids) => {
    const num = waNumber(emp?.phone)
    if (!num) { toast.error(`${emp?.name || 'Employee'} has no valid mobile number. Add it under Salary → Employees.`); return }
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
    try {
      await taskAPI.markSent(ids)
      const now = new Date().toISOString()
      setTasks((ts) => ts.map((t) => (ids.includes(t.id) ? { ...t, last_sent_at: now } : t)))
    } catch { /* the message was still opened; only the "sent" note failed */ }
  }

  const setStatus = async (t, status) => {
    try {
      const { data } = await taskAPI.update(t.id, { status })
      setTasks((ts) => ts.map((x) => (x.id === t.id ? data.data : x)))
    } catch (e) { toast.error(e.response?.data?.message || 'Could not update task') }
  }
  const remove = async (t) => {
    if (!window.confirm(`Delete task "${t.title}"?`)) return
    try { await taskAPI.remove(t.id); setTasks((ts) => ts.filter((x) => x.id !== t.id)) }
    catch { toast.error('Could not delete task') }
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const body = { employee_id: form.employee_id, title: form.title, description: form.description, due_date: form.due_date, due_time: form.due_time, priority: form.priority }
      const { data } = form.id ? await taskAPI.update(form.id, body) : await taskAPI.create(body)
      setTasks((ts) => (form.id ? ts.map((x) => (x.id === form.id ? data.data : x)) : [data.data, ...ts]))
      setForm(null)
      toast.success(form.id ? 'Task updated' : 'Task added')
    } catch (err) { toast.error(err.response?.data?.message || 'Could not save task') }
    finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center py-20"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800">Employee Tasks</h1>
          <p className="text-sm text-slate-500 mt-0.5">Assign work and send it to their WhatsApp with one tap</p>
        </div>
        <button onClick={() => setForm({ ...EMPTY, employee_id: empFilter, due_date: today })}
          className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium rounded-lg px-4 py-2">
          <Plus className="h-4 w-4" /> New task
        </button>
      </div>

      {failed && <p className="text-sm text-red-600">Could not load tasks. Refresh the page to try again.</p>}
      {!failed && employees.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800">
          No employees yet. Add them under <strong>Salary → Employees</strong>, with their mobile number, to assign tasks.
        </div>
      )}

      {/* Per-employee summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {employees.map((emp) => {
          const open = openByEmp(emp.id)
          const late = open.filter(isOverdue).length
          return (
            <div key={emp.id} className={`bg-white border rounded-xl p-3 shadow-sm ${empFilter === emp.id ? 'border-amber-400' : 'border-slate-200'}`}>
              <button type="button" onClick={() => setEmpFilter(empFilter === emp.id ? '' : emp.id)} className="w-full text-left">
                <p className="text-sm font-semibold text-slate-800">{emp.name}</p>
                <p className="text-xs text-slate-500">{emp.designation || 'Staff'} · {open.length} open{late ? <span className="text-red-600 font-medium"> · {late} overdue</span> : ''}</p>
              </button>
              <button type="button" disabled={!open.length} onClick={() => sendWhatsApp(emp, listMessage(emp, open), open.map((t) => t.id))}
                className="mt-2 w-full flex items-center justify-center gap-1.5 text-xs font-medium rounded-lg px-3 py-1.5 bg-green-600 hover:bg-green-700 disabled:bg-slate-200 disabled:text-slate-400 text-white">
                <Send className="h-3.5 w-3.5" /> Send all {open.length || ''} open tasks on WhatsApp
              </button>
            </div>
          )
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {[['open', 'Open'], ['done', 'Done'], ['all', 'All']].map(([k, l]) => (
          <button key={k} onClick={() => setView(k)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${view === k ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
        <select value={empFilter} onChange={(e) => setEmpFilter(e.target.value)} className="max-w-full border border-slate-200 rounded-lg px-3 py-1.5 text-sm bg-white">
          <option value="">All employees</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>

      {/* Task list */}
      {shown.length === 0 && !failed && <p className="text-sm text-slate-500">No tasks here.</p>}
      <div className="space-y-2">
        {shown.map((t) => {
          const emp = empById[t.employee_id]
          const done = t.status === 'done'
          return (
            <div key={t.id} className={`bg-white border rounded-xl p-3 shadow-sm ${isOverdue(t) ? 'border-red-300' : 'border-slate-200'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${done ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{t.title}</p>
                  {t.description && <p className="text-xs text-slate-500 mt-0.5 whitespace-pre-line">{t.description}</p>}
                  <p className="text-xs text-slate-500 mt-1">
                    {emp?.name || 'Former employee'}
                    {when(t) && <> · due <span className={isOverdue(t) ? 'text-red-600 font-medium' : ''}>{when(t)}</span></>}
                    {t.last_sent_at && <> · sent on WhatsApp {new Date(t.last_sent_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' })}</>}
                  </p>
                </div>
                <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${PRIORITY_CLS[t.priority]}`}>{PRIORITY[t.priority]}</span>
              </div>
              <div className="flex flex-wrap gap-2 mt-2.5">
                {!done && emp && (
                  <button onClick={() => sendWhatsApp(emp, oneMessage(emp, t), [t.id])} className="flex items-center gap-1.5 text-xs font-medium rounded-lg px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white">
                    <Send className="h-3.5 w-3.5" /> {t.last_sent_at ? 'Send again' : 'Send on WhatsApp'}
                  </button>
                )}
                {done
                  ? <button onClick={() => setStatus(t, 'pending')} className="flex items-center gap-1 text-xs rounded-lg px-3 py-1.5 border border-slate-200 text-slate-600"><RotateCcw className="h-3.5 w-3.5" /> Reopen</button>
                  : <button onClick={() => setStatus(t, 'done')} className="flex items-center gap-1 text-xs rounded-lg px-3 py-1.5 border border-emerald-300 text-emerald-700 hover:bg-emerald-50"><Check className="h-3.5 w-3.5" /> Mark done</button>}
                <button onClick={() => setForm({ id: t.id, employee_id: t.employee_id, title: t.title, description: t.description || '', due_date: t.due_date || '', due_time: t.due_time || '', priority: t.priority })}
                  className="flex items-center gap-1 text-xs rounded-lg px-3 py-1.5 border border-slate-200 text-slate-600"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                <button onClick={() => remove(t)} className="flex items-center gap-1 text-xs rounded-lg px-3 py-1.5 border border-slate-200 text-red-600"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Add / edit */}
      {form && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setForm(null) }}>
          <form onSubmit={save} className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-800">{form.id ? 'Edit task' : 'New task'}</h2>
              <button type="button" onClick={() => setForm(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div>
              <label className={lbl}>Employee *</label>
              <select required value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} className={inp}>
                <option value="">Choose…</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name}{e.phone ? '' : ' (no mobile number)'}</option>)}
              </select>
            </div>
            <div><label className={lbl}>Task *</label><input required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Pack and dispatch order KP-1042" className={inp} /></div>
            <div><label className={lbl}>Details</label><textarea rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inp} placeholder="Anything they need to know" /></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className={lbl}>Due date</label><input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className={inp} /></div>
              <div><label className={lbl}>Due time</label><input type="time" value={form.due_time} onChange={(e) => setForm({ ...form, due_time: e.target.value })} className={inp} /></div>
            </div>
            <div>
              <label className={lbl}>Priority</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={inp}>
                <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
              </select>
            </div>
            <button disabled={saving} className="w-full bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg py-2.5">{saving ? 'Saving…' : 'Save task'}</button>
          </form>
        </div>
      )}
    </div>
  )
}
