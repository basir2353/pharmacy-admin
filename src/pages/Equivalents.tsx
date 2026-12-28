import { useEffect, useState } from 'react'
import { apiFetch } from '../services/http'

type Med = { id: string; canonicalName: string; brand: string; genericName: string; strength: string; dosageForm: string }
type Link = { id: string; medicineAId: string; medicineBId: string; pharmacistName: string }

const key = (m: Med) => [m.genericName, m.strength, m.dosageForm].map((v) => (v || '').toLowerCase().replace(/\s+/g, '')).join('|')
const label = (m: Med) => `${m.canonicalName} - ${m.brand} (${m.strength}, ${m.dosageForm})`

const css = `
.eq{max-width:960px;margin:0 auto;padding:28px;display:grid;gap:20px;color:#143d38}
.eq-hero{padding:26px 28px;border-radius:22px;color:#fff;background:linear-gradient(135deg,#0f766e,#14a08f);box-shadow:0 14px 34px rgba(15,118,110,.25)}
.eq-hero h2{margin:0 0 6px;font-size:24px;color:#fff}.eq-hero p{margin:0;opacity:.85;font-size:14px}
.eq-card{background:#fff;border:1px solid #e0efeb;border-radius:20px;padding:24px;box-shadow:0 8px 24px rgba(20,61,56,.06)}
.eq-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
.eq label{display:grid;gap:6px;font-size:13px;font-weight:600}
.eq select,.eq input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid #cfe3de;background:#f7fbfa;font:inherit;color:inherit}
.eq select:focus,.eq input:focus{outline:2px solid #14a08f;border-color:transparent}
.eq button{font:inherit;font-weight:600;border-radius:12px;cursor:pointer;border:0}
.eq-main{margin-top:18px;padding:13px 28px;background:#0f766e;color:#fff}
.eq-main:disabled{opacity:.4;cursor:not-allowed}
.eq-row{display:flex;gap:14px;align-items:center;justify-content:space-between;padding:14px 0;border-top:1px solid #eef5f3}
.eq-row small{display:block;color:#6b8580;margin-top:4px}
.eq-del{padding:8px 14px;background:#fdecec;color:#b42318}
.eq-msg{margin:14px 0 0;font-size:14px}
`

export default function Equivalents() {
  const [meds, setMeds] = useState<Med[]>([])
  const [links, setLinks] = useState<Link[]>([])
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')

  async function load() {
    const m = (await apiFetch('/compare/equivalents/medicines')) as { medicines: Med[] }
    const l = (await apiFetch('/compare/equivalents')) as { items: Link[] }
    setMeds(m.medicines)
    setLinks(l.items)
  }
  const fail = (e: unknown) => setMsg(e instanceof Error ? e.message : 'Something went wrong')
  useEffect(() => { load().catch(fail) }, [])

  const first = meds.find((m) => m.id === a)
  const matches = first ? meds.filter((m) => m.id !== a && first.genericName && key(m) === key(first)) : []
  const show = (id: string) => { const m = meds.find((x) => x.id === id); return m ? label(m) : 'Unknown medicine' }

  async function approve() {
    try {
      await apiFetch('/compare/equivalents', { method: 'POST', body: JSON.stringify({ medicineAId: a, medicineBId: b, pharmacistName: name }) })
      setMsg('Alternative approved')
      setB('')
      await load()
    } catch (e) { fail(e) }
  }

  async function remove(id: string) {
    if (!window.confirm('Remove this approval?')) return
    try {
      await apiFetch(`/compare/equivalents/${id}`, { method: 'DELETE' })
      setMsg('Approval removed')
      await load()
    } catch (e) { fail(e) }
  }

  return (
    <div className="eq">
      <style>{css}</style>
      <div className="eq-hero">
        <h2>Approved alternatives</h2>
        <p>Only medicines with the same generic name, strength and form can be paired.</p>
      </div>
      <div className="eq-card">
        <div className="eq-grid">
          <label>Medicine
            <select value={a} onChange={(e) => { setA(e.target.value); setB('') }}>
              <option value="">Choose medicine</option>
              {meds.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}
            </select>
          </label>
          <label>Alternative
            <select value={b} onChange={(e) => setB(e.target.value)} disabled={!a}>
              <option value="">{a && !matches.length ? 'No matching medicine' : 'Choose alternative'}</option>
              {matches.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}
            </select>
          </label>
          <label>Pharmacist
            <input placeholder="Pharmacist name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        <button className="eq-main" onClick={approve} disabled={!a || !b || !name.trim()}>Approve alternative</button>
        {msg && <p className="eq-msg">{msg}</p>}
      </div>
      <div className="eq-card">
        <h3>Approved list ({links.length})</h3>
        {!links.length && <small>No approvals yet.</small>}
        {links.map((l) => (
          <div className="eq-row" key={l.id}>
            <div><strong>{show(l.medicineAId)}</strong> &harr; <strong>{show(l.medicineBId)}</strong><small>Approved by {l.pharmacistName}</small></div>
            <button className="eq-del" onClick={() => remove(l.id)}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  )
}