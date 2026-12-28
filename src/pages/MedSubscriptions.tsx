import { Modal } from '../components/Modal'
import { useEffect, useState } from 'react'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'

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
const tone: Record<string, string> = { active: 'var(--good)', paused: 'var(--amber)', cancelled: 'var(--bad)' }

export function MedSubscriptionsPage() {
  const { notify } = useDashboard()
  const [items, setItems] = useState<any[]>([])
  const [status, setStatus] = useState('all')
  const [version, setVersion] = useState(0)
  const [open, setOpen] = useState<any>(null)
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState<{ id: string; action: string; name: string } | null>(null)
  const [reason, setReason] = useState('')

  useEffect(() => {
    apiFetch('/admin/medicine-subscriptions').then((r) => setItems((r as { items: any[] }).items)).catch((e) => notify(fail(e)))
  }, [version])

  async function act() {
    if (!pending || !reason.trim()) return
    try {
      await apiFetch(`/admin/medicine-subscriptions/${pending.id}/${pending.action}`, { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) })
      setPending(null)
      setVersion((v) => v + 1)
      notify('Subscription updated')
    } catch (e) { notify(fail(e)) }
  }
  const ask = (s: any, action: string) => { setReason(''); setPending({ id: s.id, action, name: s.customer.name }) }
  const count = (id: string) => items.filter((s) => id === 'all' || s.status === id).length
  const stats: [string, string, number][] = [
    ['all', 'All subscriptions', count('all')], ['active', 'Active', count('active')], ['paused', 'Paused', count('paused')], ['cancelled', 'Cancelled', count('cancelled')],
  ]

  const visible = items.filter((s) => (status === 'all' || s.status === status) &&
    `${s.name} ${s.customer.name} ${s.customer.email} ${s.customer.phone}`.toLowerCase().includes(query.toLowerCase()))
  return (
    <>
      <div className="page-head">
        <div><h1>Medicine Subscriptions</h1><p className="sub">Weekly and monthly refills.</p></div>
        <span className="count-pill">{visible.length} shown</span>
      </div>
      <style>{css}</style>
      <div className="ax-stats">
        {stats.map(([id, label, n]) => (
          <button key={id} type="button" className={`ax-stat${status === id ? ' on' : ''}`} onClick={() => setStatus(id)}><b>{n}</b>{label}</button>
        ))}
      </div>
      <article className="card">
        <div className="table-head">
          <h2>Subscriptions</h2>
          <label className="search"><input placeholder="Search customer or plan" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Customer</th><th>Plan</th><th>Medicines</th><th>Address</th><th>Next refill</th><th>Last refills</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {visible.map((s) => (
                <tr key={s.id} onClick={() => setOpen(s)} style={{ cursor: 'pointer' }}>
                  <td className="id-cell"><div>{s.customer.name}</div><div className="mini">{s.customer.email} {s.customer.phone}</div></td>
                  <td>{s.name}<div className="mini">{s.frequency}</div></td>
                  <td>{s.items.map((i: any) => <div key={i.id}>{i.product.name} x {i.quantity} ({i.product.price})</div>)}</td>
                  <td>{s.address ? `${s.address.line} ${s.address.city}` : '-'}</td>
                  <td>{s.status === 'cancelled' ? '-' : date(s.nextRefillAt)}</td>
                  <td>{s.refills.map((r: any) => <div key={r.id} className="mini">{date(r.dueAt)}, {r.status}</div>)}</td>
                  <td><span className="ax-badge" style={{ color: tone[s.status] }}>{s.status}</span></td>
                  <td onClick={(e) => e.stopPropagation()}><div className="ax-actions">
                    {s.status === 'active' ? <button type="button" className="btn-soft" onClick={() => ask(s, 'pause')}>Pause</button> : null}
                    {s.status === 'paused' ? <button type="button" className="btn-soft" onClick={() => ask(s, 'resume')}>Resume</button> : null}
                    {s.status !== 'cancelled' ? <button type="button" className="btn-soft" onClick={() => ask(s, 'cancel')}>Cancel</button> : null}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 ? <div className="empty">No subscriptions found.</div> : null}
        </div>
      </article>
      <Modal open={Boolean(open)} title={open?.name ?? ''} onClose={() => setOpen(null)}>
        {open ? (
          <>
            <div className="ax-grid">
              {[
                ['Customer', open.customer.name], ['Email', open.customer.email], ['Phone', open.customer.phone || '-'],
                ['Status', open.status], ['Frequency', open.frequency], ['Started', date(open.createdAt)],
                ['Next refill', open.status === 'cancelled' ? '-' : date(open.nextRefillAt)], ['Last refill', date(open.lastRefillAt)],
                ['Address', open.address ? `${open.address.line}, ${open.address.city}` : '-'],
              ].map(([label, value]) => <div key={label}>{label}<b>{value}</b></div>)}
            </div>
            <h3>Medicines</h3>
            {open.items.map((i: any) => <div key={i.id} className="profile-stat"><span>{i.product.name} x {i.quantity}</span><b>{i.product.price} each</b></div>)}
            <div className="profile-stat"><span>Total per refill</span><b>{open.items.reduce((t: number, i: any) => t + Number(i.product.price) * i.quantity, 0).toLocaleString()}</b></div>
            <h3>Refill history</h3>
            {open.refills.length === 0 ? <div className="mini">No refills yet.</div>
              : open.refills.map((r: any) => <div key={r.id} className="profile-stat"><span>{date(r.dueAt)} {r.orderNumber}</span><b>{r.status}</b></div>)}
          </>
        ) : null}
      </Modal>
      <Modal open={Boolean(pending)} title={pending ? `${pending.action[0].toUpperCase()}${pending.action.slice(1)} subscription` : ''} onClose={() => setPending(null)}>
        <p>This changes the subscription for {pending?.name}.</p>
        <label className="field">Reason<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <div className="modal-actions">
          <button type="button" className="btn-soft" onClick={() => setPending(null)}>Back</button>
          <button type="button" className="btn-dark" disabled={!reason.trim()} onClick={() => void act()}>Confirm</button>
        </div>
      </Modal>
    </>
  )
}
