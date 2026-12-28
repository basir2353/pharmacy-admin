import { useCallback, useEffect, useState } from 'react'
import { PharmacyApplicationForm, PharmacyApplicationReview, type PharmacyApplicationProfile, type PharmacyApplicationStatus } from '../components/PharmacyOnboardingForms'
import { pharmacyOnboardingApi as api, type PharmacyApplicationDetail, type PharmacyApplicationRow } from '../services/pharmacyOnboarding'

const emptyProfile: PharmacyApplicationProfile = { name: '', address: '', city: '', country: '', phone: '', mapLat: null, mapLng: null }
const message = (error: unknown) => error instanceof Error ? error.message : 'The request could not be completed.'

function DocumentPreview({ document, close }: { document: { url: string; type: string }; close: () => void }) {
  useEffect(() => () => URL.revokeObjectURL(document.url), [document.url])
  return <section className="card" aria-label="Document preview">
    <div className="btn-row"><button type="button" onClick={close}>Close preview</button>
      <a href={document.url} download>Download document</a></div>
    {document.type.startsWith('image/') ? <img src={document.url} alt="Application document" style={{ maxWidth: '100%' }} />
      : document.type === 'application/pdf' ? <iframe title="Application document" src={document.url} style={{ width: '100%', height: '65vh' }} />
        : <p>Use Download document to view this file.</p>}
  </section>
}

/** Prepared applicant workspace. The host can mount it once the HTTP contract is available. */
export function PharmacyOnboardingApplicant() {
  const [detail, setDetail] = useState<PharmacyApplicationDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState<{ url: string; type: string } | null>(null)
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    void api.mine().then((result) => { if (active) setDetail(result.detail) })
      .catch((cause: unknown) => { if (active) setError(message(cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])
  async function refresh() { setDetail((await api.mine()).detail) }
  async function save(profile: PharmacyApplicationProfile) {
    if (!detail) setDetail((await api.create(profile)).detail)
    else { await api.save(detail.application.id, profile); await refresh() }
  }
  function applicationId() {
    if (!detail) throw new Error('Save the application draft first.')
    return detail.application.id
  }
  async function openDocument(documentId: string) { setPreview(await api.applicantDocument(applicationId(), documentId)) }
  if (loading) return <p role="status">Loading application…</p>
  if (error) return <p role="alert">{error} <button type="button" onClick={() => setAttempt((value) => value + 1)}>Retry</button></p>
  return <div className="space-y-4">
    {preview && <DocumentPreview document={preview} close={() => setPreview(null)} />}
    <PharmacyApplicationForm key={detail?.application.id ?? 'new'} profile={detail ? {
      name: detail.store.name ?? '', address: detail.store.address ?? '', city: detail.store.city ?? '', country: detail.store.country ?? '',
      phone: detail.store.phone ?? '', mapLat: detail.store.mapLat, mapLng: detail.store.mapLng,
    } : emptyProfile} status={detail?.application.status ?? 'draft'} documents={detail?.documents ?? []}
      events={detail?.events ?? []} revision={detail?.application.revision ?? 0} isNew={!detail}
      requiredCategories={detail?.requiredCategories ?? []} onSave={save}
      onUpload={async (category, file) => { await api.upload(applicationId(), category, file); await refresh() }}
      onSubmit={async (reason) => { await api.submit(applicationId(), reason); await refresh() }} onPreview={openDocument} />
  </div>
}

/** Prepared review queue. Navigation remains unmounted until the API is available. */
export function PharmacyOnboardingReviewQueue() {
  const [status, setStatus] = useState<PharmacyApplicationStatus>('submitted')
  const [offset, setOffset] = useState(0)
  const [rows, setRows] = useState<PharmacyApplicationRow[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<PharmacyApplicationDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{ url: string; type: string } | null>(null)
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision((value) => value + 1), [])
  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setDetail(null)
    void Promise.all([api.queue(status, offset), selected ? api.detail(selected) : Promise.resolve(null)])
      .then(([queue, result]) => { if (active) { setRows(queue.applications); setDetail(result?.detail ?? null) } })
      .catch((cause: unknown) => { if (active) setError(message(cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [status, offset, selected, revision])
  async function openDocument(documentId: string) {
    if (!selected) throw new Error('Select an application first.')
    setPreview(await api.reviewDocument(selected, documentId))
  }
  return <section className="card space-y-4">
    <h2>Pharmacy onboarding</h2>
    <label>Application status <select value={status} onChange={(e) => {
      setStatus(e.target.value as PharmacyApplicationStatus); setOffset(0); setSelected(null); setPreview(null)
    }}>{(['submitted', 'corrections_requested', 'rejected', 'approved', 'suspended', 'draft'] as const).map((value) =>
      <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
    {loading && <p role="status">Loading applications…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={reload}>Retry</button></p>}
    {!loading && !error && <><ul>{rows.map((row) => <li key={row.id}><button type="button" onClick={() => {
      setSelected(row.id); setPreview(null)
    }}>{row.name || 'Unnamed draft'} · {row.city || 'City not provided'}</button></li>)}</ul>
      {!rows.length && <p>No applications in this queue.</p>}
      <div className="btn-row"><button type="button" disabled={!offset} onClick={() => { setOffset(Math.max(0, offset - 25)); setSelected(null) }}>Previous</button>
        <button type="button" disabled={rows.length < 25} onClick={() => { setOffset(offset + 25); setSelected(null) }}>Next</button></div></>}
    {detail && <><h3>{detail.store.name || 'Unnamed pharmacy'}</h3><p>{detail.store.address}, {detail.store.city} · {detail.store.phone}</p>
      <PharmacyApplicationReview key={detail.application.id} status={detail.application.status} documents={detail.documents} events={detail.events}
        onPreview={openDocument} onDecision={async (decision, reason) => {
          await api.decide(detail.application.id, decision, reason); setPreview(null); setSelected(null); reload()
        }} /></>}
    {preview && <DocumentPreview document={preview} close={() => setPreview(null)} />}
  </section>
}
