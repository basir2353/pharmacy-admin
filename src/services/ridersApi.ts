import { apiFetch } from './http'

export type RiderApprovalStatus = 'pending' | 'approved' | 'rejected'

export type AdminRider = {
  id: string
  name: string
  phone: string
  vehicle: string
  notes: string
  active: boolean
  isPrimary?: boolean
  email?: string
  approvalStatus: RiderApprovalStatus
  idDocumentUrl?: string
  licenseDocumentUrl?: string
  vehicleDocumentUrl?: string
  preferredStoreName?: string | null
  storeName?: string | null
  storeId?: string | null
  rejectedReason?: string
  reviewedAt?: string | null
  createdAt?: string
  lastLat?: number | null
  lastLng?: number | null
  lastLocationAt?: string | null
  currentOrderNumber?: string | null
  currentOrderStatus?: string | null
  currentOrderAddress?: string | null
  isDelivering?: boolean
}

export type RiderOrderHistoryItem = {
  number: string
  status: string
  total: number
  paymentLabel: string
  paymentStatus: string
  addressLine: string
  deliveryType: string
  createdAt: string
  customerName: string
  customerPhone: string
  storeName: string
  storeId: string
  codExpectedAmount: number | null
  codCollectedAmount: number | null
  codCollectedAt: string | null
  codCollectionNote: string
  activities: { label: string; detail: string; actor: string; createdAt: string }[]
}

export async function listAdminRiders(params: {
  status?: RiderApprovalStatus | 'all'
  storeId?: string
  pending?: boolean
}) {
  const query = new URLSearchParams()
  if (params.pending) query.set('pending', '1')
  else if (params.status) query.set('status', params.status)
  if (params.storeId) query.set('storeId', params.storeId)
  const payload = (await apiFetch(`/admin/riders?${query.toString()}`)) as { riders: AdminRider[] }
  return payload.riders ?? []
}

export async function getAdminRiderDetail(id: string) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}`) as Promise<{
    rider: AdminRider
    orders: RiderOrderHistoryItem[]
  }>
}

export async function getRiderAnalytics(id: string, range: 'today' | 'yesterday' | 'week' | 'month' | 'lifetime' | 'custom' = 'month', from?: string, to?: string) {
  const query = new URLSearchParams()
  query.set('range', range)
  if (from) query.set('from', from)
  if (to) query.set('to', to)
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/analytics?${query.toString()}`) as Promise<{
    riderId: string
    analytics: {
      completedDeliveries: number
      averageDeliveryTimeMinutes: number | null
      customerRating: number | null
      customerRatingCount: number
      acceptanceRate: number | null
      customerRatingStatus: 'available' | 'not_available'
      customerRatingReason: string
      acceptanceStatus: 'available' | 'not_available'
      acceptanceReason: string
      failedDeliveries: number
      failedDeliveryRate: number | null
      monthlyEarnings: {
        amount: number
        status: 'associated_delivery_fees_not_rider_payout' | 'configured_ledger_earnings'
        netEarnings: number | null
        pendingPayout: number | null
        paidAmount: number | null
        codCollectedExcluded: boolean
        payoutNote: string
      }
    }
  }>
}

export type AdminRiderReviewRow = {
  id: string
  orderNumber: string
  customerName: string
  rating: number
  comment: string
  status: string
  moderationNote: string
  createdAt: string
}

export type AdminRiderOfferRow = {
  id: string
  orderNumber: string
  orderStatus: string
  status: string
  createdAt: string
  expiresAt: string
  notifiedAt: string | null
  acceptedAt: string | null
  rejectedAt: string | null
  expiredAt: string | null
  cancelledAt: string | null
  reassignedAt: string | null
  events: Array<{ type: string; note: string; createdAt: string }>
}

export type AdminRiderEarningEntry = {
  id: string
  orderId: string | null
  source: string
  status: string
  currency: string
  grossAmount: number
  netAmount: number
  referenceKey: string
  note: string
  payoutId: string | null
  createdAt: string
}

export type AdminRiderPayoutRow = {
  id: string
  status: string
  currency: string
  amount: number
  method: string
  reference: string
  note: string
  approvedAt: string | null
  paidAt: string | null
  reversedAt: string | null
  createdAt: string
}

export type AdminRiderEarningsPayload = {
  total: number
  page: number
  limit: number
  balance: {
    pending: number
    payable: number
    approved: number
    paid: number
    reversed: number
    payoutApproved: number
    payoutPaid: number
  }
  entries: AdminRiderEarningEntry[]
  payouts: AdminRiderPayoutRow[]
}

export type RiderPayoutConfig = {
  enabled: boolean
  fixedPerDelivery: number
  percentOfDeliveryFee: number
  configured: boolean
}

export async function getRiderReviews(id: string, page = 1, limit = 20) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/reviews?page=${page}&limit=${limit}`) as Promise<{
    total: number
    page: number
    limit: number
    reviews: AdminRiderReviewRow[]
  }>
}

export async function getRiderOffers(id: string) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/offers`) as Promise<{
    offers: AdminRiderOfferRow[]
  }>
}

export async function getRiderEarnings(id: string, page = 1, limit = 20) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/earnings?page=${page}&limit=${limit}`) as Promise<AdminRiderEarningsPayload>
}

export async function moderateRiderReview(reviewId: string, status: 'hidden' | 'removed', moderationNote: string) {
  return apiFetch(`/admin/rider-reviews/${encodeURIComponent(reviewId)}/moderate`, {
    method: 'POST',
    body: JSON.stringify({ status, moderationNote }),
  })
}

export async function approveRiderEarning(entryId: string) {
  return apiFetch(`/admin/riders/earnings/${encodeURIComponent(entryId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function markRiderEarningPayable(entryId: string) {
  return apiFetch(`/admin/riders/earnings/${encodeURIComponent(entryId)}/payable`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function createRiderPayout(
  riderId: string,
  body: { amount: number; currency: string; method?: string; reference?: string; note?: string; entryIds: string[] },
) {
  return apiFetch(`/admin/riders/${encodeURIComponent(riderId)}/payouts`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function approveRiderPayout(payoutId: string) {
  return apiFetch(`/admin/riders/payouts/${encodeURIComponent(payoutId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function confirmRiderPayout(payoutId: string, body: { method: string; reference: string }) {
  return apiFetch(`/admin/riders/payouts/${encodeURIComponent(payoutId)}/confirm`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function getRiderPayoutConfig() {
  return apiFetch('/admin/rider-payout-config') as Promise<{ config: RiderPayoutConfig }>
}

export async function updateRiderPayoutConfig(body: {
  enabled: boolean
  fixedPerDelivery: number
  percentOfDeliveryFee: number
}) {
  return apiFetch('/admin/rider-payout-config', {
    method: 'PUT',
    body: JSON.stringify(body),
  }) as Promise<{ config: RiderPayoutConfig }>
}

export async function createAdminRider(input: {
  storeId: string
  name: string
  phone?: string
  vehicle?: string
  notes?: string
  email?: string
  password?: string
  requireApproval?: boolean
  isPrimary?: boolean
}) {
  return apiFetch('/admin/riders', {
    method: 'POST',
    body: JSON.stringify(input),
  }) as Promise<AdminRider>
}

export async function approveAdminRider(id: string, storeId: string, isPrimary = false) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: JSON.stringify({ storeId, isPrimary }),
  })
}

export async function rejectAdminRider(id: string, reason: string) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export async function patchAdminRider(id: string, body: { active?: boolean }) {
  return apiFetch(`/admin/riders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export type DeliveryExceptionRow = {
  id: string
  orderNumber: string
  orderStatus: string
  storeId: string
  riderId: string | null
  reportedRiderId?: string | null
  riderName: string
  customerName: string
  customerPhone: string
  addressLine: string
  detail: string
  proofId?: string | null
  lat?: number | null
  lng?: number | null
  actor: string
  createdAt: string
  deliveryFailedAt?: string | null
  deliveryFailReason?: string
  deliveryReturnInitiatedAt?: string | null
  deliveryReturnedAt?: string | null
  deliveryReturnCondition?: string
  deliveryRetryCount?: number
  resolution?: {
    status: string
    reason: string
    actor: string
    resolvedAt: string
  } | null
}

export type FailedDeliveryRow = {
  orderNumber: string
  status: string
  storeId: string
  riderId: string | null
  riderName: string
  customerName: string
  customerPhone: string
  addressLine: string
  deliveryFailedAt: string | null
  deliveryFailReason: string
  deliveryReturnInitiatedAt: string | null
  deliveryReturnInitiatedByRiderId?: string | null
  deliveryReturnNote: string
  deliveryReturnedAt: string | null
  deliveryReturnCondition: string
  deliveryRetryCount: number
  lastDeliveryRetryAt: string | null
  items: Array<{ id: string; name: string; quantity: number; requiresBatch: boolean }>
  proofs: Array<{
    id: string
    kind: string
    lat: number | null
    lng: number | null
    note: string
    createdAt: string
  }>
}

export async function listDeliveryIssues(storeId?: string) {
  const query = new URLSearchParams()
  if (storeId) query.set('storeId', storeId)
  const qs = query.toString()
  const payload = (await apiFetch(
    `/admin/delivery-exceptions${qs ? `?${qs}` : ''}`,
  )) as {
    exceptions?: DeliveryExceptionRow[]
    failedDeliveries?: FailedDeliveryRow[]
  }
  return {
    exceptions: payload.exceptions ?? [],
    failedDeliveries: payload.failedDeliveries ?? [],
  }
}

export async function listDeliveryExceptions(storeId?: string) {
  const issues = await listDeliveryIssues(storeId)
  return issues.exceptions
}

export async function confirmReturnReceipt(
  orderNumber: string,
  body: {
    condition: 'intact' | 'damaged' | 'partial'
    restock: boolean
    note?: string
    items?: Array<{ orderItemId: string; quantity: number; batchNumber?: string }>
  },
) {
  return apiFetch(`/admin/orders/${encodeURIComponent(orderNumber)}/confirm-return`, {
    method: 'POST',
    body: JSON.stringify(body),
  }) as Promise<{
    ok: boolean
    orderNumber: string
    status: string
    condition: string
    restocked: boolean
    restockedUnits: number
    deliveryReturnedAt: string
  }>
}

export async function retryFailedDelivery(
  orderNumber: string,
  body: {
    targetStatus: 'preparing' | 'out_for_delivery'
    riderId?: string
    note: string
  },
) {
  return apiFetch(`/admin/orders/${encodeURIComponent(orderNumber)}/retry-delivery`, {
    method: 'POST',
    body: JSON.stringify(body),
  }) as Promise<{
    ok: boolean
    orderNumber: string
    status: string
    riderId: string | null
    riderName: string | null
    attemptNumber: number
    retriedAt: string
  }>
}

export async function acknowledgeDeliveryException(
  orderNumber: string,
  note: string,
  exceptionId?: string,
) {
  return apiFetch(`/admin/orders/${encodeURIComponent(orderNumber)}/acknowledge-exception`, {
    method: 'POST',
    body: JSON.stringify({ note, exceptionId }),
  }) as Promise<{
    ok: boolean
    orderNumber: string
    orderStatus: string
    resolution: {
      id: string
      status: string
      reason: string
      actor: string
      resolvedAt: string
    }
  }>
}

export type CodSubmissionRow = {
  id: string
  reference: string
  riderId: string
  riderName: string
  riderPhone?: string
  storeId?: string
  storeName?: string
  amount: number
  status: string
  note: string
  createdAt: string
  orderNumbers: string[]
  itemCount: number
  outstanding: number
  reconciliation?: {
    id: string
    status: string
    verifiedAmount: number
    discrepancy: number
    note: string
    adminName: string
    adminId: string
    createdAt: string
  } | null
}

export async function listCodSubmissions(storeId?: string) {
  const query = new URLSearchParams()
  if (storeId) query.set('storeId', storeId)
  const qs = query.toString()
  const payload = (await apiFetch(`/admin/cod/submissions${qs ? `?${qs}` : ''}`)) as {
    submissions: CodSubmissionRow[]
  }
  return payload.submissions ?? []
}

export async function reconcileCodSubmission(
  id: string,
  input: { verifiedAmount: number; note?: string; action?: 'reconcile' | 'reject' },
) {
  return apiFetch(`/admin/cod/submissions/${encodeURIComponent(id)}/reconcile`, {
    method: 'POST',
    body: JSON.stringify(input),
  }) as Promise<{ reconciliation: Record<string, unknown> }>
}

export type CodDailySettlementAdminRow = {
  id: string
  reference: string
  riderId: string
  riderName: string
  storeId: string
  storeName: string
  settlementDate: string
  expectedCod: number
  collectedCod: number
  submittedCash: number
  reconciledCash: number
  remainingCash: number
  discrepancyTotal: number
  orderCount: number
  status: string
  note: string
  reviewNote: string
  reviewedByName: string | null
  reviewedAt: string | null
  createdAt: string
}

export type CodDiscrepancyAdminRow = {
  id: string
  reference: string
  riderId: string
  riderName: string
  storeId: string
  storeName: string
  orderNumber: string
  submissionReference: string | null
  category: string
  expectedAmount: number | null
  actualAmount: number | null
  explanation: string
  hasEvidence: boolean
  status: string
  adminNote: string
  reviewedByName: string | null
  reviewedAt: string | null
  createdAt: string
}

export async function listCodSettlements(storeId?: string) {
  const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : ''
  const payload = (await apiFetch(`/admin/cod/settlements${qs}`)) as {
    settlements: CodDailySettlementAdminRow[]
  }
  return payload.settlements ?? []
}

export async function reviewCodSettlement(
  id: string,
  input: { action: 'approve' | 'reject'; note?: string },
) {
  return apiFetch(`/admin/cod/settlements/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: JSON.stringify(input),
  }) as Promise<{ settlement: CodDailySettlementAdminRow }>
}

export async function listCodDiscrepancies(storeId?: string) {
  const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : ''
  const payload = (await apiFetch(`/admin/cod/discrepancies${qs}`)) as {
    discrepancies: CodDiscrepancyAdminRow[]
  }
  return payload.discrepancies ?? []
}

export async function reviewCodDiscrepancy(
  id: string,
  input: { status: 'reviewed' | 'resolved' | 'rejected'; adminNote: string },
) {
  return apiFetch(`/admin/cod/discrepancies/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: JSON.stringify(input),
  }) as Promise<{ discrepancy: CodDiscrepancyAdminRow }>
}
