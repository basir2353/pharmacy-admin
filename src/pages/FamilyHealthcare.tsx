import { useEffect, useState } from 'react'
import { Modal } from '../components/Modal'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'

type Person = { id: string; name: string; email: string }
type Customer = Person & { _count: { familyMembers: number } }
type Access = { id: string; status: string; createdAt: string; owner: Person; caregiver: Person }
type Member = {
  id: string; displayName: string; relationship: string; dateOfBirth: string | null; gender: string; isSelf?: boolean
  bloodGroup?: string; phone?: string; heightCm?: number | null; weightKg?: number | null
  conditions?: string; emergencyName?: string; emergencyPhone?: string; notes?: string
  allergies?: { enteredName: string }[]; medications?: { enteredName: string }[]
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
const tone: Record<string, string> = { requested: 'var(--amber)', approved: 'var(--good)', rejected: 'var(--bad)', revoked: 'var(--bad)' }

const css = `
.fh-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:16px}
.fh-stat{text-align:left;background:var(--card);color:var(--ink);border:2px solid var(--line);border-radius:16px;padding:14px 18px;font:inherit;cursor:pointer}
.fh-stat b{display:block;font-size:28px}.fh-stat.on{border-color:var(--teal)}
.fh-who{display:flex;align-items:center;gap:10px}
.fh-av{width:36px;height:36px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--teal);color:#fff;font-size:12px;font-weight:700}
.fh-badge{display:inline-block;padding:4px 10px;border-radius:99px;font-size:12px;font-weight:700;text-transform:capitalize;border:1px solid currentColor}
.fh-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}
`

function Who({ name, sub }: { name: string; sub: string }) {
  return (
    <div className="fh-who">
      <span className="fh-av">{initials(name)}</span>
      <div><div>{name}</div><div className="mini">{sub}</div></div>
    </div>
  )
}

export function FamilyHealthcarePage() {
  const { notify } = useDashboard()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [summary, setSummary] = useState({ profiles: 0, pending: 0, approved: 0 })
  const [customers, setCustomers] = useState<Customer[]>([])
  const [access, setAccess] = useState<Access[]>([])
  const [owner, setOwner] = useState<Customer | null>(null)
  const [members, setMembers] = useState<Member[] | null>(null)
  const [detail, setDetail] = useState<Member | null>(null)
  const [removing, setRemoving] = useState<Access | null>(null)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 350)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    const t = setInterval(() => setVersion((v) => v + 1), 30000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([
      apiFetch(`/admin/family?q=${encodeURIComponent(search)}`),
      apiFetch('/admin/family/access'),
    ]).then(([list, requests]) => {
      if (!active) return
      const data = list as { summary: typeof summary; customers: Customer[] }
      setSummary(data.summary)
      setCustomers(data.customers)
      setAccess((requests as { items: Access[] }).items)
      setError('')
    }).catch((e) => active && setError(message(e)))
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [search, version])

  useEffect(() => {
    if (!owner) return
    let active = true
    apiFetch(`/admin/family/customers/${owner.id}`)
      .then((r) => active && setMembers((r as { items: Member[] }).items))
      .catch((e) => { if (active) { setMembers([]); notify(message(e)) } })
    return () => { active = false }
  }, [owner?.id, version])

  function openOwner(c: Customer) {
    if (c.id === owner?.id) return
    setMembers(null)
    setOwner(c)
  }

  async function openDetail(id: string) {
    try {
      const result = await apiFetch(`/admin/family/members/${id}`) as { item: Member }
      setDetail(result.item)
    } catch (e) { notify(message(e)) }
  }

  function closeRemove() { setRemoving(null); setReason('') }

  async function remove() {
    if (!removing) return
    if (!reason.trim()) { notify('Reason is required'); return }
    setSaving(true)
    try {
      await apiFetch(`/admin/family/access/${removing.id}/revoke`, { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) })
      notify(removing.status === 'requested' ? 'Request rejected' : 'Access revoked')
      closeRemove()
      setVersion((v) => v + 1)
    } catch (e) { notify(message(e)) } finally { setSaving(false) }
  }

  const shown = filter === 'all' ? access : access.filter((a) => a.status === filter)
  const action = removing?.status === 'requested' ? 'Reject request' : 'Revoke access'
  const rows: [string, unknown][] = detail ? [
    ['Blood group', detail.bloodGroup], ['Phone', detail.phone],
    ['Height (cm)', detail.heightCm], ['Weight (kg)', detail.weightKg],
    ['Conditions', detail.conditions],
    ['Allergies', detail.allergies?.map((a) => a.enteredName).join(', ')],
    ['Medicines', detail.medications?.map((m) => m.enteredName).join(', ')],
    ['Emergency contact', `${detail.emergencyName ?? ''} ${detail.emergencyPhone ?? ''}`.trim()],
    ['Notes', detail.notes],
  ] : []
  const stats = [
    { key: 'all', label: 'Family profiles', value: summary.profiles },
    { key: 'requested', label: 'Pending requests', value: summary.pending },
    { key: 'approved', label: 'Approved caregivers', value: summary.approved },
  ]

  return (
    <>
      <style>{css}</style>
      <div className="page-head">
        <div>
          <h1>Family Healthcare</h1>
          <p className="sub">Family profiles and caregiver access.</p>
        </div>
        <button className="btn-soft" type="button" onClick={() => setVersion((v) => v + 1)}>Refresh</button>
      </div>
      {error ? <div className="card" role="alert" style={{ color: 'var(--bad)' }}>Could not load data: {error}. Press Refresh to try again.</div> : null}

      <div className="fh-stats">
        {stats.map((s) => (
          <button key={s.key} type="button" className={`fh-stat${filter === s.key ? ' on' : ''}`} onClick={() => setFilter(s.key)}>
            <b>{loading ? '…' : s.value}</b>{s.label}
          </button>
        ))}
      </div>

      <section className="split-2">
        <article className="card">
          <div className="table-head">
            <h2>Customers</h2>
            <label className="search">
              <span className="sr-only">Search customers</span>
              <input placeholder="Search name or email" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Customer</th><th>Members</th></tr></thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id} tabIndex={0} style={{ cursor: 'pointer' }} className={owner?.id === c.id ? 'is-selected' : ''}
                    onClick={() => openOwner(c)} onKeyDown={(e) => e.key === 'Enter' && openOwner(c)}>
                    <td className="id-cell"><Who name={c.name} sub={c.email} /></td>
                    <td>{c._count.familyMembers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {customers.length === 0 ? <div className="empty">{loading ? 'Loading…' : search ? 'No customer matches this search.' : 'No customer has a family profile or caregiver yet.'}</div> : null}
          </div>
        </article>

        <article className="card">
          <h2>{owner ? `${owner.name}'s family` : 'Family members'}</h2>
          {!owner ? <div className="empty">Select a customer to see their family members.</div>
            : members === null ? <div className="empty">Loading…</div>
            : members.length === 0 ? <div className="empty">No family members added yet.</div>
            : members.map((m) => (
              <div key={m.id} className="fh-row">
                <Who name={m.displayName} sub={[m.isSelf ? 'Self' : m.relationship, m.gender, m.dateOfBirth?.slice(0, 10)].filter(Boolean).join(', ')} />
                <button className="btn-soft" type="button" onClick={() => void openDetail(m.id)}>View health details</button>
              </div>
            ))}
        </article>
      </section>

      <article className="card">
        <div className="table-head">
          <h2>Caregiver requests</h2>
          <label>
            <span className="sr-only">Filter by status</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="requested">Requested</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="revoked">Revoked</option>
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Owner</th><th>Caregiver</th><th>Status</th><th>Date</th><th></th></tr></thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id}>
                  <td className="id-cell"><Who name={a.owner.name} sub={a.owner.email} /></td>
                  <td className="id-cell"><Who name={a.caregiver.name} sub={a.caregiver.email} /></td>
                  <td><span className="fh-badge" style={{ color: tone[a.status] ?? 'var(--muted)' }}>{a.status}</span></td>
                  <td><span className="mini">{new Date(a.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></td>
                  <td>{a.status === 'approved' || a.status === 'requested'
                    ? <button className="btn-soft" type="button" onClick={() => setRemoving(a)}>{a.status === 'approved' ? 'Revoke' : 'Reject'}</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 ? <div className="empty">{loading ? 'Loading…' : 'No requests to show.'}</div> : null}
        </div>
      </article>

      <Modal open={Boolean(detail)} title={detail?.displayName ?? ''} onClose={() => setDetail(null)}>
        {rows.map(([label, value]) => (
          <div key={label} className="fh-row"><span>{label}</span><b>{String(value || '-')}</b></div>
        ))}
      </Modal>

      <Modal open={Boolean(removing)} title={action} onClose={closeRemove}>
        <p>{removing?.caregiver.name} and {removing?.owner.name} will be notified.</p>
        <label className="field">
          Reason
          <input value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={closeRemove}>Cancel</button>
          <button className="btn-dark" type="button" disabled={saving || !reason.trim()} onClick={() => void remove()}>{saving ? 'Saving…' : action}</button>
        </div>
      </Modal>
    </>
  )
}
