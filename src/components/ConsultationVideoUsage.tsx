import { useEffect, useState } from 'react'
import { apiFetch } from '../services/http'

export function ConsultationVideoUsagePanel() {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    void apiFetch('/admin/consultations/video-status').then(setStatus).catch((err) => setError(err instanceof Error ? err.message : 'Could not load video usage'))
  }, [open])
  return <section className="card mt">
    <button className="btn-soft" type="button" onClick={() => setOpen(!open)}>{open ? 'Close video usage' : 'Video consultation usage'}</button>
    {open && <div className="mt">
      <h2>Video consultation usage</h2>
      {error && <p role="alert">{error}</p>}
      {status && <>
        <p className="sub">Provider configured: {status.providerConfigured ? 'yes' : 'no'}. Recording: disabled. Paid usage: {status.paidUsageEnabled ? 'enabled' : 'disabled'}.</p>
        <p className="sub">{String(status.yearMonth)} · {String(status.standardMinutes)} of {String(status.freeStandardMinutes)} free standard minutes used · {String(status.remainingStandardMinutes)} remaining.</p>
        {status.alert ? <p role="alert">Video usage is approaching the free monthly quota.</p> : null}
        {status.blocked ? <p role="alert">The free video quota is exhausted. Paid video usage stays disabled.</p> : null}
      </>}
    </div>}
  </section>
}
