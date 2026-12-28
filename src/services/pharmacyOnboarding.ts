import type { PharmacyApplicationDocument, PharmacyApplicationEvent, PharmacyApplicationProfile, PharmacyApplicationStatus } from '../components/PharmacyOnboardingForms'
import { apiFetch, fetchPrivateObjectUrl } from './http'

// Proposed HTTP contract. The server routes are not enabled yet.
export type PharmacyApplicationDetail = {
  application: { id: string; status: PharmacyApplicationStatus; revision: number }
  store: PharmacyApplicationProfile
  documents: PharmacyApplicationDocument[]
  events: PharmacyApplicationEvent[]
  requiredCategories: string[]
}

export type PharmacyApplicationRow = {
  id: string; name: string; city: string | null; status: PharmacyApplicationStatus; revision: number; createdAt: string
}

const applicant = '/onboarding/pharmacies'
const review = '/admin/onboarding/pharmacies'
const id = encodeURIComponent

export const pharmacyOnboardingApi = {
  mine: () => apiFetch(`${applicant}/mine`) as Promise<{ detail: PharmacyApplicationDetail | null }>,
  create: (profile: PharmacyApplicationProfile) => apiFetch(applicant, { method: 'POST', body: JSON.stringify(profile) }) as Promise<{ detail: PharmacyApplicationDetail }>,
  save: (applicationId: string, profile: PharmacyApplicationProfile) => apiFetch(`${applicant}/${id(applicationId)}`, {
    method: 'PATCH', body: JSON.stringify(profile),
  }),
  upload: (applicationId: string, category: string, file: File) => {
    const body = new FormData()
    body.set('category', category)
    body.set('file', file)
    return apiFetch(`${applicant}/${id(applicationId)}/documents`, { method: 'POST', body })
  },
  submit: (applicationId: string, reason: string) => apiFetch(`${applicant}/${id(applicationId)}/submit`, {
    method: 'POST', body: JSON.stringify({ reason }),
  }),
  queue: (status: PharmacyApplicationStatus, offset = 0) => apiFetch(`${review}?${new URLSearchParams({ status, offset: String(offset), limit: '25' })}`) as Promise<{ applications: PharmacyApplicationRow[] }>,
  detail: (applicationId: string) => apiFetch(`${review}/${id(applicationId)}`) as Promise<{ detail: PharmacyApplicationDetail }>,
  decide: (applicationId: string, status: 'corrections_requested' | 'rejected' | 'approved' | 'suspended', reason: string) => apiFetch(`${review}/${id(applicationId)}/decision`, {
    method: 'POST', body: JSON.stringify({ status, reason }),
  }),
  applicantDocument: (applicationId: string, documentId: string) => fetchPrivateObjectUrl(`${applicant}/${id(applicationId)}/documents/${id(documentId)}`),
  reviewDocument: (applicationId: string, documentId: string) => fetchPrivateObjectUrl(`${review}/${id(applicationId)}/documents/${id(documentId)}`),
}
