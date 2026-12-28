import { useEffect, useState } from 'react'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'

const empty = { storeId: '', plan: 'Free', price: '0', startDate: '', endDate: '', maxStaff: '2', notes: '' }

export function ErpSubscriptionsPage() {
  const { notify } = useDashboard()
  const [data, setData] = useState<{ stores: any[]; subs: any[] }>({ stores: [], subs: [] })
  const [form, setForm] = useState(empty)
  const [version, setVersion] = useState(0)
  const fail = (e: unknown) => notify(e instanceof Error ? e.message : 'Request failed')

  useEffect(() => {
    apiFetch('/admin/erp-subscriptions').then((r) => setData(r as typeof data)).catch(fail)
  }, [version])

  async function send(url: string, body: object) {
    try {
      await apiFetch(url, { method: 'POST', body: JSON.stringify(body) })
      setForm(empty)
      setVersion((v) => v + 1)
      notify('Saved')
    } catch (e) { fail(e) }
  }

  const field = (key: keyof typeof empty, label: string, type = 'text') => (
    <label className="field">{label}
      <input type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  )

  return (
    <>
      <div className="page-head"><div><h1>ERP Subscriptions</h1><p className="sub">Pharmacy software plans.</p></div></div>
      <article className="card">
        <h2>Add subscription</h2>
        <label className="field">Pharmacy
          <select value={form.storeId} onChange={(e) => setForm({ ...form, storeId: e.target.value })}>
            <option value="">Select pharmacy</option>
            {data.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field">Plan
          <select value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
            <option>Free</option><option>Basic</option><option>Pro</option>
          </select>
        </label>
        {field('price', 'Price (PKR)', 'number')}
        {field('startDate', 'Start date', 'date')}
        {field('endDate', 'End date', 'date')}
        {field('maxStaff', 'Max staff', 'number')}
        {field('notes', 'Notes')}
        <button type="button" className="btn-dark" onClick={() => void send('/admin/erp-subscriptions', { ...form, price: Number(form.price), maxStaff: Number(form.maxStaff) })}>Add</button>
      </article>
      <article className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pharmacy</th><th>Plan</th><th>Price</th><th>Period</th><th>Staff</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {data.subs.map((s) => (
                <tr key={s.id}>
                  <td>{data.stores.find((x) => x.id === s.storeId)?.name ?? s.storeId}<div className="mini">{s.notes}</div></td>
                  <td>{s.plan}</td>
                  <td>{s.price}</td>
                  <td>{s.startDate.slice(0, 10)} to {s.endDate.slice(0, 10)}</td>
                  <td>{s.maxStaff}</td>
                  <td>{new Date(s.endDate) < new Date() ? 'Expired' : s.paid ? 'Active' : 'Unpaid'}</td>
                  <td>{s.paid ? null : <button type="button" className="btn-soft" onClick={() => void send(`/admin/erp-subscriptions/${s.id}/paid`, {})}>Mark paid</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.subs.length === 0 ? <div className="empty">No subscriptions yet.</div> : null}
        </div>
      </article>
    </>
  )
}
