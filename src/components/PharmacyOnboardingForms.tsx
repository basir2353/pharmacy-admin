import { useState, type FormEvent } from 'react'

export type PharmacyApplicationStatus = 'draft' | 'submitted' | 'corrections_requested' | 'rejected' | 'approved' | 'suspended'

export type PharmacyApplicationProfile = {
  name: string; address: string; city: string; country: string; phone: string
  mapLat: number | null; mapLng: number | null
}

export type PharmacyApplicationDocument = { id: string; revision: number; category: string; mediaType: string; byteSize: number }
export type PharmacyApplicationEvent = {
  id: string; revision: number; fromStatus: PharmacyApplicationStatus; toStatus: PharmacyApplicationStatus
  reason: string; createdAt: string
}

type ApplicantProps = {
  profile: PharmacyApplicationProfile; status: PharmacyApplicationStatus
  documents: PharmacyApplicationDocument[]; requiredCategories: readonly string[]
  events: PharmacyApplicationEvent[]; revision: number; isNew?: boolean
  onSave: (profile: PharmacyApplicationProfile) => Promise<void>
  onUpload: (category: string, file: File) => Promise<void>
  onSubmit: (reason: string) => Promise<void>
  onPreview?: (documentId: string) => Promise<void>
}

// The host supplies the actual upload and persistence operations. A successful selection alone never counts as an upload.
export function PharmacyApplicationForm({ profile, status, documents, requiredCategories, events, revision, isNew, onSave, onUpload, onSubmit, onPreview }: ApplicantProps) {
  const [draft, setDraft] = useState(profile)
  const [files, setFiles] = useState<Record<string, File | undefined>>({})
  const [fileInputs, setFileInputs] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const editable = ['draft', 'corrections_requested', 'rejected', 'suspended'].includes(status)
  const profileEditable = ['draft', 'corrections_requested', 'rejected'].includes(status)
  const nextRevision = revision + 1
  const missingCategories = requiredCategories.filter((category) =>
    !documents.some((doc) => doc.category === category && doc.revision === nextRevision))

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setNotice('')
    try { await action(); setNotice(success) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The application could not be updated.') }
    finally { setBusy(false) }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    void run(() => onSave(draft), 'Draft saved.')
  }

  return <section className="space-y-4" aria-label="Pharmacy application">
    <h2 className="text-lg font-semibold">Pharmacy application</h2>
    <p>Current status: {status.replaceAll('_', ' ')}</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      {([['name', 'Pharmacy name'], ['address', 'Street address'], ['city', 'City'], ['country', 'Country'], ['phone', 'Contact phone']] as const).map(([key, label]) =>
        <label key={key} className="grid gap-1">{label}<input className="rounded border p-2" value={draft[key]} disabled={!profileEditable || busy}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} /></label>)}
      {(['mapLat', 'mapLng'] as const).map((key) => <label key={key} className="grid gap-1">{key === 'mapLat' ? 'Latitude' : 'Longitude'}
        <input className="rounded border p-2" type="number" step="any" value={draft[key] ?? ''} disabled={!profileEditable || busy}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value === '' ? null : Number(e.target.value) })} /></label>)}
      {profileEditable && <button className="rounded border px-4 py-2" disabled={busy}>{isNew ? 'Create draft' : 'Save draft'}</button>}
    </form>
    <div className="space-y-2"><h3 className="font-semibold">Documents</h3>
      {requiredCategories.length === 0 && <p>Required document categories have not been configured.</p>}
      {requiredCategories.map((category) => <div key={category} className="flex flex-wrap items-center gap-2">
        <span>{category}</span>
        <span>{documents.some((doc) => doc.category === category && doc.revision === nextRevision) ? 'Recorded for next submission' : 'Not yet recorded for next submission'}</span>
        {editable && <><input key={`${category}-${fileInputs[category] ?? 0}`} type="file" aria-label={`Select ${category}`} disabled={busy}
          onChange={(e) => setFiles({ ...files, [category]: e.target.files?.[0] })} />
          <button type="button" disabled={busy || !files[category]} onClick={() => {
            const file = files[category]
            if (file) void run(async () => {
              await onUpload(category, file)
              setFiles((current) => ({ ...current, [category]: undefined }))
              setFileInputs((current) => ({ ...current, [category]: (current[category] ?? 0) + 1 }))
            }, 'Document uploaded.')
          }}>Upload</button></>}
      </div>)}
      {onPreview && <ul>{documents.map((doc) => <li key={doc.id}>
        <button type="button" disabled={busy} onClick={() => void run(() => onPreview(doc.id), 'Document opened.')}>Preview {doc.category} · revision {doc.revision}</button>
      </li>)}</ul>}
    </div>
    <div className="space-y-2"><h3 className="font-semibold">Review history</h3>
      {events.length ? <ol>{events.map((event) => <li key={event.id}>
        {event.createdAt} · {event.toStatus.replaceAll('_', ' ')} · {event.reason}
      </li>)}</ol> : <p>No review decisions yet.</p>}
    </div>
    {editable && missingCategories.length > 0 && <p>Documents still needed for the next submission: {missingCategories.join(', ')}</p>}
    {editable && <button type="button" disabled={busy || !requiredCategories.length || missingCategories.length > 0}
      onClick={() => void run(async () => {
        if (profileEditable) await onSave(draft)
        await onSubmit('Submitted for review')
      }, 'Application submitted for review.')}>Submit for review</button>}
  </section>
}

type ReviewProps = {
  status: PharmacyApplicationStatus; documents: PharmacyApplicationDocument[]; events: PharmacyApplicationEvent[]
  onDecision: (status: 'corrections_requested' | 'rejected' | 'approved' | 'suspended', reason: string) => Promise<void>
  onPreview?: (documentId: string) => Promise<void>
}

export function PharmacyApplicationReview({ status, documents, events, onDecision, onPreview }: ReviewProps) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const choices = status === 'submitted' ? ['corrections_requested', 'rejected', 'approved'] as const
    : status === 'approved' ? ['suspended'] as const : []
  async function decide(choice: 'corrections_requested' | 'rejected' | 'approved' | 'suspended') {
    if (!reason.trim()) return
    setBusy(true); setError('')
    try { await onDecision(choice, reason.trim()); setReason('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The decision could not be saved.') }
    finally { setBusy(false) }
  }
  return <section className="space-y-4" aria-label="Pharmacy application review">
    <h2 className="text-lg font-semibold">Application review</h2>
    <p>Current status: {status.replaceAll('_', ' ')}</p>
    <h3 className="font-semibold">Document history</h3>
    <ul>{documents.map((doc) => <li key={doc.id}>{doc.category} · revision {doc.revision} · {doc.mediaType} · {doc.byteSize} bytes
      {onPreview && <button type="button" onClick={() => { void onPreview(doc.id).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not open document.')) }}>Preview</button>}
    </li>)}</ul>
    <h3 className="font-semibold">Review history</h3>
    <ol>{events.map((event) => <li key={event.id}>{event.createdAt} · {event.toStatus.replaceAll('_', ' ')} · {event.reason}</li>)}</ol>
    {choices.length > 0 && <><label className="grid gap-1">Decision reason<textarea className="rounded border p-2" maxLength={1000}
      value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2">{choices.map((choice) => <button key={choice} type="button" disabled={busy || !reason.trim()}
        onClick={() => void decide(choice)}>{choice.replaceAll('_', ' ')}</button>)}</div></>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </section>
}
