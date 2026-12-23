import { useEffect, useState } from 'react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'

type Med = Record<string, any>
const FIELDS = [
  ['dosage', 'Dose'], ['instructions', 'Instructions'], ['purpose', 'Used for'],
  ['remainingQuantity', 'Quantity left'], ['quantityUnit', 'Unit'], ['dailyUsage', 'Daily usage'],
  ['lowStockThreshold', 'Refill alert at'], ['expiryDate', 'Expiry date (YYYY-MM-DD)'],
  ['startDate', 'Start date'], ['endDate', 'End date'], ['prescriber', 'Doctor'], ['notes', 'Notes'],
]
const NUMBERS = ['remainingQuantity', 'dailyUsage', 'lowStockThreshold']
const css = `
.ax-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin-bottom:16px}
.ax-stat{text-align:left;background:var(--card);color:var(--ink);border:2px solid var(--line);border-radius:16px;padding:14px 18px;font:inherit;cursor:pointer}
.ax-stat b{display:block;font-size:28px}.ax-stat.on{border-color:var(--teal)}
.ax-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:700;border:1px solid currentColor;text-transform:capitalize;white-space:nowrap}
.ax-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.ax-grid>div{background:var(--soft);border-radius:12px;padding:10px 12px}.ax-grid b{display:block;overflow-wrap:anywhere}
.ax-actions{display:flex;gap:8px;justify-content:flex-end}
`
const fail = (e: unknown) => (e instanceof Error ? e.message : 'Request failed')
const date = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-')
const today = () => new Date().toISOString().slice(0, 10)
const isLow = (m: Med) => m.remainingQuantity <= m.lowStockThreshold
const isExpired = (m: Med) => Boolean(m.expiryDate) && m.expiryDate.slice(0, 10) < today()

export function MedicineCabinetAdminPage() {
  const { notify } = useDashboard()
  const [items, setItems] = useState<Med[]>([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [current, setCurrent] = useState<Med | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [version, setVersion] = useState(0)

  useEffect(() => {
    apiFetch('/admin/cabinet')
      .then((r) => setItems((r as { items: Med[] }).items))
      .catch((e) => notify(e instanceof Error ? e.message : 'Could not load'))
  }, [version])

  const visible = items.filter((m) =>
    (filter === 'all' || (filter === 'low' ? isLow(m) : isExpired(m))) &&
    `${m.enteredName} ${m.customer.name} ${m.customer.email}`.toLowerCase().includes(query.toLowerCase()))

  const stats: [string, string, number][] = [
    ['all', 'All medicines', items.length], ['low', 'Low stock', items.filter(isLow).length], ['expired', 'Expired', items.filter(isExpired).length],
  ]
  const badge = (m: Med) => {
    const [text, color] = isExpired(m) ? ['Expired', 'var(--bad)'] : isLow(m) ? ['Low stock', 'var(--amber)'] : ['In stock', 'var(--good)']
    return <span className="ax-badge" style={{ color }}>{text}</span>
  }

  function open(m: Med) {
    setCurrent(m)
    setForm(Object.fromEntries([...FIELDS.map(([k]) => [k, String(m[k] ?? '').slice(0, k.endsWith('Date') ? 10 : 500)]), ['reason', '']]))
  }

  async function save() {
    if (!current) return
    const body: Med = { ...form }
    for (const k of NUMBERS) body[k] = Number(form[k])
    for (const k of ['expiryDate', 'startDate', 'endDate']) body[k] = form[k] || null
    try {
      await apiFetch(`/admin/cabinet/${current.id}`, { method: 'PATCH', body: JSON.stringify(body) })
      setCurrent(null)
      setVersion((v) => v + 1)
      notify('Medicine updated')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Update failed')
    }
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Medicine Cabinet</h1><p className="sub">Customer and family medicines.</p></div>
        <span className="count-pill">{visible.length} shown</span>
      </div>
      <style>{css}</style>
      <div className="ax-stats">
        {stats.map(([id, label, n]) => (
          <button key={id} type="button" className={`ax-stat${filter === id ? ' on' : ''}`} onClick={() => setFilter(id)}><b>{n}</b>{label}</button>
        ))}
      </div>
      <article className="card">
        <div className="table-head">
          <h2>Medicines</h2>
          <label className="search"><input placeholder="Search medicine or customer" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Medicine</th><th>Patient</th><th>Dose</th><th>Stock</th><th>Expiry</th><th>Doctor</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {visible.map((m) => (
                <tr key={m.id}>
                  <td className="id-cell"><div>{m.enteredName}</div><div className="mini">{m.genericName} {m.purpose}</div></td>
                  <td className="id-cell"><div>{m.familyMember?.displayName ?? m.customer.name}</div><div className="mini">{m.customer.email}</div></td>
                  <td>{m.dosage || '-'}<div className="mini">{m.instructions}</div></td>
                  <td><b>{m.remainingQuantity}</b> {m.quantityUnit}<div className="mini">Alert at {m.lowStockThreshold}</div></td>
                  <td>{date(m.expiryDate)}</td>
                  <td>{m.prescriber || '-'}</td>
                  <td>{badge(m)}</td>
                  <td><button type="button" className="btn-soft" onClick={() => open(m)}>View / edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 ? <div className="empty">No medicines found.</div> : null}
        </div>
      </article>
      <Modal open={Boolean(current)} title={current?.enteredName ?? ''} onClose={() => setCurrent(null)}>
        {current ? (
          <div className="ax-grid">
            <div>Patient<b>{current.familyMember?.displayName ?? current.customer.name}</b></div>
            <div>Account<b>{current.customer.email}</b></div>
            <div>Generic name<b>{current.genericName || '-'}</b></div>
            <div>Status<b>{badge(current)}</b></div>
          </div>
        ) : null}
        <div className="ax-grid">
          {[...FIELDS, ['reason', 'Reason for change (required)']].map(([k, label]) => (
            <label key={k} className="field">{label.replace(' (YYYY-MM-DD)', '')}
              <input type={k.endsWith('Date') ? 'date' : NUMBERS.includes(k) ? 'number' : 'text'} min={0}
                value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-soft" onClick={() => setCurrent(null)}>Cancel</button>
          <button type="button" className="btn-dark" disabled={!form.reason?.trim()} onClick={() => void save()}>Save changes</button>
        </div>
      </Modal>
    </>
  )
}
