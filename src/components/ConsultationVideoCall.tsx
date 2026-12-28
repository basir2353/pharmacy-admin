import { useEffect, useRef, useState } from 'react'
import type { IAgoraRTCClient, ICameraVideoTrack, IMicrophoneAudioTrack } from 'agora-rtc-sdk-ng'
import { apiFetch } from '../services/http'

type VideoSession = {
  provider: 'agora'
  appId: string
  channel: string
  token: string
  uid: number
  expiresAt: string
  recording: false
  call: { id: string; appointmentId: string; status: string; startedByRole: string; durationSeconds: number }
}

function post(path: string, body: unknown) {
  return apiFetch(path, { method: 'POST', body: JSON.stringify(body) })
}

export function ConsultationVideoCall({ appointmentId, onClose }: { appointmentId: string; onClose: () => void }) {
  const localRef = useRef<HTMLDivElement | null>(null)
  const remoteRef = useRef<HTMLDivElement | null>(null)
  const clientRef = useRef<IAgoraRTCClient | null>(null)
  const tracksRef = useRef<[IMicrophoneAudioTrack, ICameraVideoTrack] | null>(null)
  const [status, setStatus] = useState('Preparing the consultation call')
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const startedAt = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    let client: IAgoraRTCClient | null = null
    const start = async () => {
      try {
        const { default: AgoraRTC } = await import('agora-rtc-sdk-ng')
        if (!active) return
        const rtcClient = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' })
        client = rtcClient
        clientRef.current = rtcClient
        const session = await post(`/consultations/appointments/${encodeURIComponent(appointmentId)}/video-session`, {}) as VideoSession
        if (!active) return
        if (session.provider !== 'agora' || session.recording !== false || Date.parse(session.expiresAt) <= Date.now()) {
          throw new Error('The video session has expired or is unavailable.')
        }
        rtcClient.on('user-published', async (user, mediaType) => {
          await rtcClient.subscribe(user, mediaType)
          if (mediaType === 'video' && remoteRef.current) user.videoTrack?.play(remoteRef.current)
          if (mediaType === 'audio') user.audioTrack?.play()
          if (active) { setStatus('Connected'); startedAt.current = Date.now() }
        })
        rtcClient.on('user-left', () => { if (active) setStatus('The other participant left') })
        rtcClient.on('connection-state-change', (current) => {
          if (!active) return
          if (current === 'RECONNECTING') setStatus('Network lost. Trying to reconnect.')
          if (current === 'CONNECTED' && startedAt.current) setStatus('Reconnected')
          if (current === 'DISCONNECTED') setStatus('Disconnected')
        })
        rtcClient.on('token-privilege-will-expire', () => { if (active) setError('The consultation session is about to expire.') })
        await rtcClient.join(session.appId, session.channel, session.token, session.uid)
        if (!active) { void rtcClient.leave(); return }
        const tracks = await AgoraRTC.createMicrophoneAndCameraTracks()
        if (!active) { tracks.forEach((track) => { track.stop(); track.close() }); void rtcClient.leave(); return }
        tracksRef.current = tracks
        if (localRef.current) tracks[1].play(localRef.current)
        await rtcClient.publish(tracks)
        if (active) setStatus(session.call.status === 'active' ? 'Connected' : 'Waiting for the other participant')
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not start the video consultation')
      }
    }
    void start()
    const heartbeat = window.setInterval(() => {
      void post(`/consultations/appointments/${encodeURIComponent(appointmentId)}/video-call/heartbeat`, {}).catch(() => undefined)
    }, 8000)
    const poll = window.setInterval(() => {
      void apiFetch(`/consultations/appointments/${encodeURIComponent(appointmentId)}/video-call`).then((result) => {
        if (!active || !result.call) return
        if (['rejected', 'missed', 'ended'].includes(result.call.status)) {
          setStatus(result.call.status === 'rejected' ? 'The call was rejected' : result.call.status === 'missed' ? 'The call timed out' : 'The call ended')
          onClose()
        }
      }).catch(() => undefined)
    }, 4000)
    const ticker = window.setInterval(() => {
      if (startedAt.current) setElapsed(Math.floor((Date.now() - startedAt.current) / 1000))
    }, 1000)
    return () => {
      active = false
      window.clearInterval(heartbeat)
      window.clearInterval(poll)
      window.clearInterval(ticker)
      tracksRef.current?.forEach((track) => { track.stop(); track.close() })
      tracksRef.current = null
      if (client) {
        void client.leave()
        client.removeAllListeners()
      }
      clientRef.current = null
    }
  }, [appointmentId, onClose])

  async function end(reject = false) {
    try {
      await post(`/consultations/appointments/${encodeURIComponent(appointmentId)}/video-call/${reject ? 'reject' : 'end'}`, {})
    } catch { /* The local call still ends if the network drop already closed the session. */ }
    onClose()
  }

  return <section className="card mt">
    <h3>Video consultation</h3>
    {error ? <p role="alert">{error}</p> : <p className="sub">{status}{elapsed ? ` · ${elapsed}s` : ''}</p>}
    <p className="sub">Recording stays disabled. Only the booked customer and assigned pharmacist can join.</p>
    <div className="btn-row">
      <div ref={localRef} style={{ width: 240, height: 160, background: '#102422' }} />
      <div ref={remoteRef} style={{ width: 320, height: 220, background: '#102422' }} />
    </div>
    <div className="btn-row mt">
      <button className="btn-soft" type="button" onClick={() => void end(true)}>Reject</button>
      <button className="btn-dark" type="button" onClick={() => void end(false)}>End call</button>
    </div>
  </section>
}
