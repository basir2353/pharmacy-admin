import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react'
import { useDashboard } from '../context/DashboardContext'
import { apiFetch } from '../services/http'
import { consultationLocalToIso, formatConsultationTime } from '../lib/consultationTime'

const ConsultationVideoCall = lazy(() => import('./ConsultationVideoCall').then((mod) => ({ default: mod.ConsultationVideoCall })))

const COMPANY_ALTERNATIVE_WARNING =
  'Alternative medicines may have different brand names. Please consult an authorized pharmacist before selecting or purchasing an alternative. Do not change your prescribed medicine without professional approval.'

type Medicine = { id: string; canonicalName: string; genericName?: string; brand: string; manufacturer?: string; strength: string; dosageForm: string }
type Formulation = { id: string; version: number; medicine: Medicine }
type ReviewEvent = { id: string; decision: string; reason: string; createdAt: string; reviewerId: string }
type Review = { id: string; status: string; validUntil: string | null; sourceFormulation: Formulation; alternativeFormulation: Formulation; events?: ReviewEvent[] }
type Policy = { id: string; version: string; reference?: string; enabled?: boolean; timeZone?: string | null }
type Slot = { id: string; startsAt: string; endsAt: string; status: string; policyId?: string; policy?: { timeZone: string | null } }
type Appointment = { id: string; status: string; customer: { name: string }; slot: Slot }
type Clarification = { id: string; prescriptionNumber: string; question: string; response: string | null; answeredAt: string | null }
type Store = { id: string; name: string }

function medicineLabel(medicine: Medicine) {
  return [medicine.canonicalName, medicine.genericName, medicine.brand, medicine.manufacturer, medicine.strength, medicine.dosageForm].filter(Boolean).join(' · ')
}

function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'Could not complete the request' }
function post(path: string, body: unknown) { return apiFetch(path, { method: 'POST', body: JSON.stringify(body) }) }

export function ClinicalReviewsPanel() {
  const { snapshot, isStorePortal } = useDashboard()
  const isSuperAdmin = !isStorePortal && snapshot?.admin.roleKey === 'ADMIN'
  const canRecordDecision = snapshot?.admin.deskRole === 'PHARMACIST'
  const [open, setOpen] = useState(false)
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [forms, setForms] = useState<Formulation[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const [policies, setPolicies] = useState<Policy[]>([])
  const [allPolicies, setAllPolicies] = useState<Policy[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [medicineId, setMedicineId] = useState('')
  const [ingredients, setIngredients] = useState('')
  const [route, setRoute] = useState('')
  const [release, setRelease] = useState('')
  const [evidence, setEvidence] = useState('')
  const [source, setSource] = useState('')
  const [alternative, setAlternative] = useState('')
  const [reviewEvidence, setReviewEvidence] = useState('')
  const [reviewId, setReviewId] = useState('')
  const [decision, setDecision] = useState<'approved' | 'rejected' | 'revoked'>('rejected')
  const [policyId, setPolicyId] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [reason, setReason] = useState('')

  const load = useCallback(async () => {
    const [m, f, r, p] = await Promise.all([
      apiFetch('/admin/clinical/medicines'), apiFetch('/admin/clinical/formulations'), apiFetch('/admin/clinical/reviews'),
      isSuperAdmin ? apiFetch('/admin/clinical/policies') : Promise.resolve({ policies: [] }),
    ])
    setMedicines(m.medicines); setForms(f.formulations); setReviews(r.reviews)
    setPolicies(r.policies)
    setAllPolicies(isSuperAdmin ? p.policies : [])
  }, [isSuperAdmin])
  useEffect(() => { if (open) void load().catch((err) => setError(errorMessage(err))) }, [open, load])
  async function save(event: FormEvent, path: string, body: unknown, clear: () => void) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try { await post(path, body); clear(); await load() } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  const formOptions = forms.map((form) => <option key={form.id} value={form.id}>{medicineLabel(form.medicine)} · revision {form.version}</option>)
  return <section className="card mt">
    <button className="btn-soft" type="button" onClick={() => setOpen(!open)}>{open ? 'Close clinical reviews' : 'Clinical equivalence reviews'}</button>
    {open && <div className="mt">
      <h2>Clinical equivalence reviews</h2>
      <p className="sub">Record formulation evidence and request a review. Approval requires an enabled clinical policy and a pharmacist decision.</p>
      <p className="sub">{COMPANY_ALTERNATIVE_WARNING}</p>
      {error && <p role="alert">{error}</p>}
      {isSuperAdmin && <ClinicalPolicyPanel policies={allPolicies} onChanged={() => void load().catch((err) => setError(errorMessage(err)))} />}
      {isSuperAdmin && <PharmacistVerificationPanel />}
      <form onSubmit={(event) => void save(event, '/admin/clinical/formulations', { medicineId,
        activeIngredients: ingredients.split('\n').map((value) => value.trim()).filter(Boolean), route, releaseCharacteristics: release, evidenceReference: evidence },
      () => { setIngredients(''); setRoute(''); setRelease(''); setEvidence('') })}>
        <h3>Record formulation</h3>
        <label className="field">Canonical medicine<select required value={medicineId} onChange={(e) => setMedicineId(e.target.value)}>
          <option value="">Choose medicine</option>{medicines.map((m) => <option key={m.id} value={m.id}>{medicineLabel(m)}</option>)}
        </select></label>
        <label className="field">Active ingredients and amounts, one per line<textarea required value={ingredients} onChange={(e) => setIngredients(e.target.value)} /></label>
        <label className="field">Route<input required value={route} onChange={(e) => setRoute(e.target.value)} /></label>
        <label className="field">Release characteristics<input required value={release} onChange={(e) => setRelease(e.target.value)} /></label>
        <label className="field">Evidence reference<input required value={evidence} onChange={(e) => setEvidence(e.target.value)} /></label>
        <button className="btn-dark" disabled={busy}>Record formulation</button>
      </form>
      <form className="mt" onSubmit={(event) => void save(event, '/admin/clinical/reviews', { sourceFormulationId: source,
        alternativeFormulationId: alternative, evidenceReference: reviewEvidence }, () => { setReviewEvidence(''); setSource(''); setAlternative('') })}>
        <h3>Request review</h3>
        <label className="field">Source formulation<select required value={source} onChange={(e) => setSource(e.target.value)}><option value="">Choose formulation</option>{formOptions}</select></label>
        <label className="field">Alternative formulation<select required value={alternative} onChange={(e) => setAlternative(e.target.value)}><option value="">Choose formulation</option>{formOptions}</select></label>
        <label className="field">Review evidence reference<input required value={reviewEvidence} onChange={(e) => setReviewEvidence(e.target.value)} /></label>
        <button className="btn-dark" disabled={busy}>Request review</button>
      </form>
      <h3>Approval and rejection history</h3>
      {!reviews.length && <p className="sub">No clinical reviews recorded.</p>}
      {reviews.map((review) => <div className="card mt" key={review.id}>
        <b>{medicineLabel(review.sourceFormulation.medicine)} → {medicineLabel(review.alternativeFormulation.medicine)}</b>
        <p className="sub">{review.status}{review.validUntil ? ` · valid until ${new Date(review.validUntil).toLocaleString()}` : ''}</p>
        {(review.events ?? []).map((event) => <p className="sub" key={event.id}>
          {event.decision} · {event.reason} · {new Date(event.createdAt).toLocaleString()}
        </p>)}
      </div>)}
      {canRecordDecision ? <form className="mt" onSubmit={(event) => void save(event, `/admin/clinical/reviews/${encodeURIComponent(reviewId)}/decision`, {
        decision, reason, ...(decision === 'approved' ? { policyId, validUntil: new Date(validUntil).toISOString() } : {}) },
      () => { setReason(''); setReviewId(''); setValidUntil(''); setPolicyId('') })}>
        <h3>Record pharmacist decision</h3>
        <label className="field">Review<select required value={reviewId} onChange={(e) => setReviewId(e.target.value)}><option value="">Choose review</option>
          {reviews.map((r) => <option key={r.id} value={r.id}>{medicineLabel(r.sourceFormulation.medicine)} → {medicineLabel(r.alternativeFormulation.medicine)} · {r.status}</option>)}
        </select></label>
        <label className="field">Decision<select value={decision} onChange={(e) => setDecision(e.target.value as typeof decision)}>
          <option value="rejected">Reject</option><option value="approved">Approve</option><option value="revoked">Revoke</option>
        </select></label>
        {decision === 'approved' && <>
          <label className="field">Enabled policy<select required value={policyId} onChange={(e) => setPolicyId(e.target.value)}><option value="">Choose policy</option>
            {policies.map((p) => <option key={p.id} value={p.id}>{p.version}</option>)}</select></label>
          <label className="field">Review valid until<input required type="datetime-local" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></label>
        </>}
        <label className="field">Decision reason<textarea required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className="btn-dark" disabled={busy}>Record decision</button>
      </form> : <p className="sub">Only a verified assigned pharmacist can approve, reject, or revoke an alternative. Super Admin can review the audit history.</p>}
    </div>}
  </section>
}

function PharmacistVerificationPanel() {
  const [userId, setUserId] = useState('')
  const [registrationNumber, setRegistrationNumber] = useState('')
  const [issuingCouncil, setIssuingCouncil] = useState('')
  const [registrationExpiresAt, setRegistrationExpiresAt] = useState('')
  const [rows, setRows] = useState<Array<{ id: string; registrationNumber: string; issuingCouncil: string; user: { name: string; email: string } }>>([])
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const data = await apiFetch('/admin/clinical/pharmacist-verifications')
    setRows(data.verifications)
  }, [])
  useEffect(() => { void load().catch((err) => setError(errorMessage(err))) }, [load])
  return <div className="mt">
    <h3>Pharmacist registration verification</h3>
    <p className="sub">Record the real registration supplied by HERA. Do not invent a pharmacist identity or registration number.</p>
    {error && <p role="alert">{error}</p>}
    <form onSubmit={(event) => { event.preventDefault(); void post('/admin/clinical/pharmacist-verifications', {
      userId: userId.trim(), registrationNumber: registrationNumber.trim(), issuingCouncil: issuingCouncil.trim(),
      registrationExpiresAt: new Date(registrationExpiresAt).toISOString(),
    }).then(() => { setUserId(''); setRegistrationNumber(''); setIssuingCouncil(''); setRegistrationExpiresAt(''); return load() }).catch((err) => setError(errorMessage(err))) }}>
      <label className="field">Pharmacist user id<input required value={userId} onChange={(e) => setUserId(e.target.value)} /></label>
      <label className="field">Registration number<input required maxLength={80} value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} /></label>
      <label className="field">Issuing council<input required maxLength={120} value={issuingCouncil} onChange={(e) => setIssuingCouncil(e.target.value)} /></label>
      <label className="field">Registration expiry<input required type="datetime-local" value={registrationExpiresAt} onChange={(e) => setRegistrationExpiresAt(e.target.value)} /></label>
      <button className="btn-dark">Record verification</button>
    </form>
    {rows.map((row) => <p className="sub" key={row.id}>{row.user.name} · {row.registrationNumber} · {row.issuingCouncil}</p>)}
  </div>
}

function ClinicalPolicyPanel({ policies, onChanged }: { policies: Policy[]; onChanged: () => void }) {
  const [version, setVersion] = useState('')
  const [reference, setReference] = useState('')
  const [enableId, setEnableId] = useState('')
  const [enableReference, setEnableReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function create(event: FormEvent) {
    event.preventDefault(); if (busy) return
    setBusy(true); setError('')
    try {
      await post('/admin/clinical/policies', { version: version.trim(), reference: reference.trim() })
      setVersion(''); setReference(''); onChanged()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  async function enable(event: FormEvent) {
    event.preventDefault(); if (busy) return
    setBusy(true); setError('')
    try {
      await post(`/admin/clinical/policies/${encodeURIComponent(enableId)}/enable`, { reference: enableReference.trim() })
      setEnableId(''); setEnableReference(''); onChanged()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return <div className="mt">
    <h3>Clinical policy configuration</h3>
    <p className="sub">Super Admin can stage a disabled policy. Activation requires the recorded company approval reference and remains blocked until this environment allows clinical policy activation.</p>
    {error && <p role="alert">{error}</p>}
    <form onSubmit={(event) => void create(event)}>
      <label className="field">Policy version<input required maxLength={80} value={version} onChange={(e) => setVersion(e.target.value)} /></label>
      <label className="field">Approval reference<input required maxLength={500} value={reference} onChange={(e) => setReference(e.target.value)} /></label>
      <button className="btn-dark" disabled={busy}>Save disabled policy</button>
    </form>
    <form className="mt" onSubmit={(event) => void enable(event)}>
      <label className="field">Policy to enable<select required value={enableId} onChange={(e) => setEnableId(e.target.value)}>
        <option value="">Choose policy</option>
        {policies.filter((policy) => !policy.enabled).map((policy) => <option key={policy.id} value={policy.id}>{policy.version}</option>)}
      </select></label>
      <label className="field">Matching approval reference<input required maxLength={500} value={enableReference} onChange={(e) => setEnableReference(e.target.value)} /></label>
      <button className="btn-dark" disabled={busy}>Enable policy</button>
    </form>
    {!policies.length && <p className="sub">No clinical policies recorded.</p>}
    {policies.map((policy) => <p className="sub" key={policy.id}>{policy.version} · {policy.enabled ? 'enabled' : 'disabled draft'} · {policy.reference || 'reference recorded'}</p>)}
  </div>
}

export function ClarificationPanel({ threadId }: { threadId: string }) {
  const [rows, setRows] = useState<Clarification[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const data = await apiFetch(`/admin/messages/${encodeURIComponent(threadId)}/clarifications`)
    setRows(data.clarifications)
  }, [threadId])
  useEffect(() => { let active = true; setRows([]); setDrafts({}); setError('');
    void load().catch((err) => { if (active) setError(errorMessage(err)) }); return () => { active = false } }, [load])
  async function answer(event: FormEvent, id: string) {
    event.preventDefault(); if (busy) return
    setBusy(true); setError('')
    try { await post(`/admin/clarifications/${encodeURIComponent(id)}/answer`, { response: drafts[id] });
      setDrafts((previous) => ({ ...previous, [id]: '' })); await load() }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return <div className="mt"><h3>Prescription clarifications</h3>
    {error && <p role="alert">{error}</p>}
    {!rows.length && !error && <p className="sub">No linked questions.</p>}
    {rows.map((row) => <div className="card mt" key={row.id}><b>{row.prescriptionNumber}</b><p>{row.question}</p>
      {row.answeredAt ? <p>Response · {row.response}</p> : <form onSubmit={(event) => void answer(event, row.id)}>
        <label className="field">Pharmacist response<textarea required maxLength={1000} value={drafts[row.id] || ''}
          onChange={(e) => setDrafts({ ...drafts, [row.id]: e.target.value })} /></label>
        <button className="btn-dark" disabled={busy}>Send response</button>
      </form>}
    </div>)}
  </div>
}

export function PharmacistSchedulePanel({ stores, activeStoreId }: { stores: Store[]; activeStoreId: string | null }) {
  const [open, setOpen] = useState(false)
  const [storeId, setStoreId] = useState(activeStoreId || '')
  const [policies, setPolicies] = useState<Policy[]>([])
  const [slots, setSlots] = useState<Slot[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [policyId, setPolicyId] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [video, setVideo] = useState(false)
  const [videoAppointmentId, setVideoAppointmentId] = useState<string | null>(null)
  const [incoming, setIncoming] = useState<Array<{ appointmentId: string }>>([])
  const selectedStore = activeStoreId || storeId
  const selectedZone = policies.find((policy) => policy.id === policyId)?.timeZone
  const slotZone = (slot: Slot) => slot.policy?.timeZone ?? policies.find((policy) => policy.id === slot.policyId)?.timeZone
  const load = useCallback(async () => {
    if (!selectedStore) return
    const [data, capabilities] = await Promise.all([
      apiFetch(`/consultations/pharmacist/schedule?storeId=${encodeURIComponent(selectedStore)}`),
      apiFetch('/consultations/capabilities'),
    ])
    setPolicies(data.policies); setSlots(data.slots); setAppointments(data.appointments)
    setVideo(capabilities.video)
    if (capabilities.video) {
      const ringing = await apiFetch('/consultations/video-calls/incoming')
      setIncoming(ringing.calls ?? [])
    } else setIncoming([])
  }, [selectedStore])
  useEffect(() => { setPolicies([]); setSlots([]); setAppointments([]); setPolicyId(''); setError(''); setVideoAppointmentId(null); setIncoming([]); setVideo(false);
    if (open) void load().catch((err) => setError(errorMessage(err))) }, [open, load])
  useEffect(() => {
    if (!open || !video) return
    const timer = window.setInterval(() => { void load().catch(() => undefined) }, 5000)
    return () => window.clearInterval(timer)
  }, [open, video, load])
  async function save(path: string, body: unknown) {
    if (busy) return
    setBusy(true); setError('')
    try { await post(path, body); await load() } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  function prepareVideo(id: string) {
    setError('')
    setVideoAppointmentId(id)
  }
  return <section className="card mt">
    <button className="btn-soft" type="button" onClick={() => setOpen(!open)}>{open ? 'Close consultation schedule' : 'Pharmacist consultation schedule'}</button>
    {open && <div className="mt"><h2>Consultation schedule</h2>
      {!activeStoreId && <label className="field">Pharmacy<select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
        <option value="">Choose pharmacy</option>{stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
      </select></label>}
      {error && <p role="alert">{error}</p>}
      {selectedStore && <>
        {!policies.length && <p className="sub">No approved scheduling policy is available for publishing slots.</p>}
        <form onSubmit={(event) => {
          event.preventDefault()
          const startsAt = selectedZone && consultationLocalToIso(start, selectedZone)
          const endsAt = selectedZone && consultationLocalToIso(end, selectedZone)
          if (!startsAt || !endsAt || startsAt >= endsAt) {
            setError('Enter a valid start and later end in the selected policy time zone.')
            return
          }
          void save('/consultations/pharmacist/slots', { storeId: selectedStore, policyId, startsAt, endsAt })
        }}>
          <label className="field">Policy<select required value={policyId} onChange={(e) => setPolicyId(e.target.value)}><option value="">Choose policy</option>
            {policies.map((p) => <option key={p.id} value={p.id}>{p.version}</option>)}</select></label>
          <label className="field">Start ({selectedZone || 'choose policy'})<input required type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field">End ({selectedZone || 'choose policy'})<input required type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <button className="btn-dark" disabled={busy || !selectedZone}>Publish slot</button>
        </form>
        <h3>Published slots</h3>{slots.map((slot) => <div className="btn-row" key={slot.id}>
          <span>{formatConsultationTime(slot.startsAt, slotZone(slot))} · {slot.status}</span>
          {slot.status === 'open' && <button className="btn-soft" disabled={busy} onClick={() => void save(`/consultations/pharmacist/slots/${encodeURIComponent(slot.id)}/withdraw`, {})}>Withdraw</button>}
        </div>)}
        {incoming.map((call) => <div className="btn-row" key={call.appointmentId}>
          <span>Incoming customer video call</span>
          <button className="btn-soft" disabled={busy} onClick={() => prepareVideo(call.appointmentId)}>Accept video call</button>
          <button className="btn-soft" disabled={busy} onClick={() => void save(`/consultations/appointments/${encodeURIComponent(call.appointmentId)}/video-call/reject`, {})}>Reject video call</button>
        </div>)}
        <h3>Appointments</h3>{appointments.map((appointment) => <div className="btn-row" key={appointment.id}>
          <span>{appointment.customer.name} · {formatConsultationTime(appointment.slot.startsAt, slotZone(appointment.slot))} · {appointment.status}</span>
          {video && appointment.status === 'booked' && <button className="btn-soft" disabled={busy} onClick={() => prepareVideo(appointment.id)}>Start video consultation</button>}
          {appointment.status === 'booked' && <button className="btn-soft" disabled={busy} onClick={() => void save(`/consultations/pharmacist/appointments/${encodeURIComponent(appointment.id)}/complete`, {})}>Complete</button>}
        </div>)}
        {videoAppointmentId && <Suspense fallback={<p className="sub">Loading video consultation</p>}>
          <ConsultationVideoCall appointmentId={videoAppointmentId} onClose={() => { setVideoAppointmentId(null); void load().catch(() => undefined) }} />
        </Suspense>}
        {!video && <p className="sub">Video consultations are unavailable until HERA supplies company-owned Agora credentials. Recording stays disabled.</p>}
      </>}
    </div>}
  </section>
}

type SchedulePolicy = { id: string; version: string; enabled: boolean; approvalReference: string | null;
  cancellationLeadMinutes: number; rescheduleLeadMinutes: number; approvedAt: string | null;
  slotDurationMinutes?: number | null; consultationFee?: string | number | null; feeCurrency?: string | null;
  timeZone?: string | null; operatingHours?: unknown }

/** Super Admin can stage a policy record; activation stays behind the Backend's company-approval gate. */
export function ConsultationPolicyDraftPanel() {
  const [open, setOpen] = useState(false)
  const [policies, setPolicies] = useState<SchedulePolicy[]>([])
  const [version, setVersion] = useState('')
  const [cancellation, setCancellation] = useState('60')
  const [reschedule, setReschedule] = useState('60')
  const [duration, setDuration] = useState('15')
  const [fee, setFee] = useState('0.00')
  const [feeCurrency, setFeeCurrency] = useState('PKR')
  const [timeZone, setTimeZone] = useState('Asia/Karachi')
  const [operatingHours, setOperatingHours] = useState(JSON.stringify([
    { weekday: 1, startLocal: '10:00', endLocal: '20:00' }, { weekday: 2, startLocal: '10:00', endLocal: '20:00' },
    { weekday: 3, startLocal: '10:00', endLocal: '20:00' }, { weekday: 4, startLocal: '10:00', endLocal: '20:00' },
    { weekday: 5, startLocal: '10:00', endLocal: '20:00' }, { weekday: 6, startLocal: '10:00', endLocal: '20:00' },
    { weekday: 0, startLocal: '11:00', endLocal: '17:00' },
  ]))
  const [approvalReference, setApprovalReference] = useState('')
  const [approveId, setApproveId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const data = await apiFetch('/admin/consultations/policies')
    setPolicies(data.policies)
  }, [])
  useEffect(() => { if (open) void load().catch((err) => setError(errorMessage(err))) }, [open, load])
  async function create(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const hours = operatingHours.trim() ? JSON.parse(operatingHours) : null
      await post('/admin/consultations/policies', { version: version.trim(),
        cancellationLeadMinutes: cancellation.trim() ? Number(cancellation) : 60,
        rescheduleLeadMinutes: reschedule.trim() ? Number(reschedule) : 60,
        noShowAfterMinutes: 10, noShowLimitCount: 3, noShowWindowDays: 30, bookingPauseDays: 14,
        minNoticeMinutes: 30, bookingHorizonDays: 7, responseTargetMinutes: 15,
        consultationRetentionYears: 5, ordinaryChatRetentionMonths: 24,
        slotDurationMinutes: duration.trim() ? Number(duration) : null,
        consultationFee: fee.trim() || null, feeCurrency: feeCurrency.trim().toUpperCase() || null,
        timeZone: timeZone.trim() || null, operatingHours: hours })
      setVersion(''); setCancellation('60'); setReschedule('60'); setDuration('15'); setFee('0.00'); setFeeCurrency('PKR')
      setTimeZone('Asia/Karachi'); await load()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return <section className="card mt">
    <button className="btn-soft" type="button" onClick={() => setOpen(!open)}>{open ? 'Close schedule policy drafts' : 'Schedule policy drafts'}</button>
    {open && <div className="mt"><h2>Schedule policy drafts</h2>
      <p className="sub">Approved launch values: 15 minutes, free initial consultation, Asia/Karachi, Monday–Saturday 10:00–20:00, Sunday 11:00–17:00, 60-minute cutoffs, no-show after 10 minutes, 5-year consultation retention. Drafts stay disabled until Super Admin records an approval reference.</p>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={(event) => void create(event)}>
        <label className="field">Policy version<input required maxLength={80} value={version} onChange={(e) => setVersion(e.target.value)} /></label>
        <label className="field">Cancellation cutoff in minutes<input type="number" min={0} max={10080} step={1} value={cancellation} onChange={(e) => setCancellation(e.target.value)} /></label>
        <label className="field">Rescheduling cutoff in minutes<input type="number" min={0} max={10080} step={1} value={reschedule} onChange={(e) => setReschedule(e.target.value)} /></label>
        <label className="field">Slot duration in minutes (company supplied)<input type="number" min={1} step={1} value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
        <label className="field">Consultation fee (company supplied)<input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
        <label className="field">Fee currency (ISO code)<input maxLength={3} value={feeCurrency} onChange={(e) => setFeeCurrency(e.target.value.toUpperCase())} /></label>
        <label className="field">IANA time zone (company supplied)<input value={timeZone} onChange={(e) => setTimeZone(e.target.value)} /></label>
        <label className="field">Operating hours JSON (weekday 0–6, local start/end)<textarea rows={4} value={operatingHours} onChange={(e) => setOperatingHours(e.target.value)} /></label>
        <button className="btn-dark" disabled={busy}>Save disabled draft</button>
      </form>
      <h3>Recorded policies</h3>
      {!policies.length && !error && <p className="sub">No schedule policies recorded.</p>}
      {policies.map((policy) => <p className="sub" key={policy.id}>{policy.version} · {policy.enabled ? 'enabled' : 'disabled draft'} · cancellation {policy.cancellationLeadMinutes ?? 'unset'} min · rescheduling {policy.rescheduleLeadMinutes ?? 'unset'} min
        · slot {policy.slotDurationMinutes ?? 'unset'} min · fee {policy.consultationFee ?? 'unset'} {policy.feeCurrency ?? ''} · {policy.timeZone ?? 'time zone unset'}</p>)}
      <form className="mt" onSubmit={(event) => { event.preventDefault(); void (async () => {
        if (busy) return
        setBusy(true); setError('')
        try {
          await post(`/admin/consultations/policies/${encodeURIComponent(approveId)}/approve`, { approvalReference: approvalReference.trim() })
          setApproveId(''); setApprovalReference(''); await load()
        } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
      })() }}>
        <label className="field">Policy to enable<select required value={approveId} onChange={(e) => setApproveId(e.target.value)}>
          <option value="">Choose policy</option>
          {policies.filter((policy) => !policy.enabled).map((policy) => <option key={policy.id} value={policy.id}>{policy.version}</option>)}
        </select></label>
        <label className="field">Approval reference<input required maxLength={200} value={approvalReference} onChange={(e) => setApprovalReference(e.target.value)} /></label>
        <button className="btn-dark" disabled={busy}>Enable selected consultation policy</button>
      </form>
    </div>}
  </section>
}
