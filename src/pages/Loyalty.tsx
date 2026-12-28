import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiFetch } from '../services/http'

type Policy = { id: string; version: string; enabled: boolean; approvalReference: string | null; rules: Record<string, unknown> }
type Tier = { id: string; name: string; eligibility: { minEligibleSpendMinor?: number; minNetPurchasePointsMinor?: number } }
type Defaults = {
  rules: Record<string, unknown>
  pending: Record<string, boolean>
  notes: string[]
}

function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'Could not complete the request' }

export function LoyaltyPage() {
  const [defaults, setDefaults] = useState<Defaults | null>(null)
  const [policies, setPolicies] = useState<Policy[]>([])
  const [tiers, setTiers] = useState<Tier[]>([])
  const [selected, setSelected] = useState('')
  const [version, setVersion] = useState('')
  const [approvalReference, setApprovalReference] = useState('')
  const [tierName, setTierName] = useState('')
  const [tierThreshold, setTierThreshold] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [d, p] = await Promise.all([apiFetch('/admin/loyalty/defaults'), apiFetch('/admin/loyalty/policies')])
    setDefaults(d); setPolicies(p.policies)
  }, [])
  useEffect(() => { void load().catch((err) => setError(errorMessage(err))) }, [load])
  useEffect(() => {
    if (!selected) { setTiers([]); return }
    void apiFetch(`/admin/loyalty/policies/${encodeURIComponent(selected)}/tiers`)
      .then((data) => setTiers(data.tiers)).catch((err) => setError(errorMessage(err)))
  }, [selected])

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError('')
    try { await work(); await load() } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  async function createDraft(event: FormEvent) {
    event.preventDefault()
    if (!defaults) return
    await run(async () => {
      await apiFetch('/admin/loyalty/policies', { method: 'POST', body: JSON.stringify({
        version: version.trim(), rules: { ...defaults.rules, effectiveFrom: new Date(Date.now() + 120_000).toISOString() },
      }) })
      setVersion('')
    })
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Loyalty & membership</h1>
          <p className="sub">Super Admin configuration for rewards, cashback, referrals, redemption, stacking, funding, and membership tiers.</p>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <section className="card">
        <h2>Company-supplied defaults</h2>
        <p className="sub">Approved launch values are ready for a disabled draft. Activation still requires a Super Admin approval reference and complete Silver, Gold, and Platinum tiers.</p>
        {defaults?.notes.map((note) => <p className="sub" key={note}>{note}</p>)}
        <form className="mt" onSubmit={(event) => void createDraft(event)}>
          <label className="field">Policy version<input required maxLength={80} value={version} onChange={(e) => setVersion(e.target.value)} /></label>
          <button className="btn-dark" disabled={busy || !defaults}>Save disabled draft from supplied defaults</button>
        </form>
      </section>
      <section className="card mt">
        <h2>Recorded policies</h2>
        {!policies.length && <p className="sub">No loyalty policies recorded.</p>}
        {policies.map((policy) => (
          <div className="btn-row" key={policy.id}>
            <button className="btn-soft" type="button" onClick={() => setSelected(policy.id)}>
              {policy.version} · {policy.enabled ? 'enabled' : 'disabled draft'}
            </button>
          </div>
        ))}
        {selected && <>
          <form className="mt" onSubmit={(event) => { event.preventDefault(); void run(async () => {
            await apiFetch(`/admin/loyalty/policies/${encodeURIComponent(selected)}/approve`, {
              method: 'POST', body: JSON.stringify({ approvalReference: approvalReference.trim() }),
            })
            setApprovalReference('')
          }) }}>
            <label className="field">Approval reference<input required maxLength={200} value={approvalReference} onChange={(e) => setApprovalReference(e.target.value)} /></label>
            <button className="btn-dark" disabled={busy}>Enable selected policy</button>
            <p className="sub">Record Silver at PKR 0, Gold at PKR 25,000 (2500000 minor units), and Platinum at PKR 75,000 (7500000 minor units) before enabling.</p>
          </form>
          <button className="btn-soft mt" type="button" disabled={busy} onClick={() => void run(async () => {
            await apiFetch(`/admin/loyalty/policies/${encodeURIComponent(selected)}/silver-default`, { method: 'POST', body: '{}' })
            const data = await apiFetch(`/admin/loyalty/policies/${encodeURIComponent(selected)}/tiers`)
            setTiers(data.tiers)
          })}>Ensure Silver default tier</button>
          <form className="mt" onSubmit={(event) => { event.preventDefault(); void run(async () => {
            await apiFetch(`/admin/loyalty/policies/${encodeURIComponent(selected)}/tiers`, { method: 'POST', body: JSON.stringify({
              name: tierName.trim(), minEligibleSpendMinor: Number(tierThreshold),
            }) })
            setTierName(''); setTierThreshold('')
            const data = await apiFetch(`/admin/loyalty/policies/${encodeURIComponent(selected)}/tiers`)
            setTiers(data.tiers)
          }) }}>
            <h3>Add a configured tier</h3>
            <p className="sub">Thresholds are rolling 365-day eligible merchandise spend in minor units. Gold is 2500000 and Platinum is 7500000.</p>
            <label className="field">Tier name<input required maxLength={80} value={tierName} onChange={(e) => setTierName(e.target.value)} /></label>
            <label className="field">Minimum eligible spend (minor units)<input required type="number" min={0} step={1} value={tierThreshold} onChange={(e) => setTierThreshold(e.target.value)} /></label>
            <button className="btn-dark" disabled={busy}>Save disabled tier</button>
          </form>
          <h3>Tiers on selected policy</h3>
          {!tiers.length && <p className="sub">No tiers recorded.</p>}
          {tiers.map((tier) => <p className="sub" key={tier.id}>{tier.name} · eligible spend {tier.eligibility?.minEligibleSpendMinor ?? 'unset'} minor units</p>)}
        </>}
      </section>
    </>
  )
}
