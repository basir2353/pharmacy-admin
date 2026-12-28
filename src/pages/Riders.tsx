import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bike,
  Check,
  ClipboardList,
  FileText,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Search,
  Truck,
  Wallet,
  X,
} from 'lucide-react'
import { Modal } from '../components/Modal'
import { RiderTrackingMap } from '../components/RiderTrackingMap'
import { useDashboard } from '../context/DashboardContext'
import {
  BOARD_COLUMNS,
  boardColumnForOrder,
  canAssignOrReassignRider,
  isCodOrder,
  isDeliveryOrder,
  needsRiderAssignment,
  statusBadgeClass,
  type DeliveryBoardColumn,
} from '../lib/deliveryOps'
import { formatWhen, money, orderLabel } from '../lib/format'
import { hashQuery } from '../nav'
import {
  approveAdminRider,
  approveRiderEarning,
  approveRiderPayout,
  confirmRiderPayout,
  createAdminRider,
  createRiderPayout,
  getAdminRiderDetail,
  getRiderAnalytics,
  getRiderEarnings,
  getRiderOffers,
  getRiderPayoutConfig,
  getRiderReviews,
  listAdminRiders,
  markRiderEarningPayable,
  moderateRiderReview,
  acknowledgeDeliveryException,
  confirmReturnReceipt,
  listDeliveryIssues,
  retryFailedDelivery,
  updateRiderPayoutConfig,
  type AdminRiderEarningEntry,
  type AdminRiderEarningsPayload,
  type AdminRiderOfferRow,
  type AdminRiderReviewRow,
  type FailedDeliveryRow,
  type RiderPayoutConfig,
  listCodDiscrepancies,
  listCodSettlements,
  listCodSubmissions,
  patchAdminRider,
  reconcileCodSubmission,
  rejectAdminRider,
  reviewCodDiscrepancy,
  reviewCodSettlement,
  type AdminRider,
  type CodDailySettlementAdminRow,
  type CodDiscrepancyAdminRow,
  type CodSubmissionRow,
  type DeliveryExceptionRow,
  type RiderApprovalStatus,
  type RiderOrderHistoryItem,
} from '../services/ridersApi'

function locationFreshnessLabel(recordedAt?: string | null, lat?: number | null, lng?: number | null) {
  if (lat == null || lng == null || !recordedAt) return { label: 'Unavailable', tone: 'off' as const }
  const age = Date.now() - new Date(recordedAt).getTime()
  if (!Number.isFinite(age) || age < 0) return { label: 'Unavailable', tone: 'off' as const }
  if (age > 2 * 60 * 1000) return { label: `Stale (${Math.round(age / 1000)}s)`, tone: 'warn' as const }
  return { label: 'Fresh', tone: 'on' as const }
}
import { apiFetch, fetchPrivateObjectUrl } from '../services/http'
import type { AdminOrder } from '../types'

type HubTab = 'overview' | 'map' | 'riders' | 'assignments' | 'board' | 'cod' | 'exceptions'
type RiderFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'active' | 'inactive' | 'available'

const PAGE_SIZE = 12


function approvalLabel(status: RiderApprovalStatus) {
  if (status === 'pending') return 'Pending'
  if (status === 'approved') return 'Approved'
  return 'Rejected'
}

const HUB_TABS: HubTab[] = ['overview', 'riders', 'assignments', 'board', 'cod', 'exceptions']

function hubFromHash(): HubTab {
  const q = hashQuery('tab') as HubTab
  return HUB_TABS.includes(q) ? q : 'overview'
}

export function RidersPage() {
  const {
    snapshot,
    notify,
    activeStoreId,
    activeStore,
    assignOrderRider,
    reload,
  } = useDashboard()
  const pharmacies = snapshot?.pharmacies ?? []
  const isSuperAdmin = snapshot?.admin.roleKey === 'ADMIN'
  const canReconcileCod =
    isSuperAdmin ||
    snapshot?.admin.deskRole === 'OWNER' ||
    snapshot?.admin.deskRole === 'STORE_MANAGER'
  const orders = useMemo(
    () =>
      (snapshot?.orders ?? []).filter(
        (order) =>
          isDeliveryOrder(order) &&
          (!activeStoreId || order.pharmacyId === activeStoreId),
      ),
    [snapshot?.orders, activeStoreId],
  )

  const [hub, setHub] = useState<HubTab>(hubFromHash)

  useEffect(() => {
    const sync = () => {
      const q = hashQuery('tab') as HubTab
      if (HUB_TABS.includes(q)) setHub(q)
    }
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  const [riderFilter, setRiderFilter] = useState<RiderFilter>('all')
  const [riders, setRiders] = useState<AdminRider[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)

  const [selectedId, setSelectedId] = useState('')
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  const phase4Request = useRef(0)
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailOrders, setDetailOrders] = useState<RiderOrderHistoryItem[]>([])
  const [detailLoading, setDetailLoading] = useState(false)

  const [approveStoreId, setApproveStoreId] = useState('')
  const [makePrimary, setMakePrimary] = useState(false)
  const [rejectReason, setRejectReason] = useState('Documents were not accepted')
  const [confirmAction, setConfirmAction] = useState<null | 'approve' | 'reject' | 'toggle'>(null)

  const [previewUrl, setPreviewUrl] = useState('')
  const [previewMime, setPreviewMime] = useState('')
  const [previewTitle, setPreviewTitle] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    vehicle: 'Bike',
    storeId: '',
    notes: '',
  })

  const [assignOrderId, setAssignOrderId] = useState('')
  const [assignRiderId, setAssignRiderId] = useState('')
  const [assignOpen, setAssignOpen] = useState(false)
  const [storeRiders, setStoreRiders] = useState<Array<{ id: string; name: string; activeOrderCount: number }>>([])
  const [assignBusy, setAssignBusy] = useState(false)
  const [boardFilter, setBoardFilter] = useState<DeliveryBoardColumn | 'all'>('all')
  const [codQuery, setCodQuery] = useState('')
  const [exceptions, setExceptions] = useState<DeliveryExceptionRow[]>([])
  const [failedDeliveries, setFailedDeliveries] = useState<FailedDeliveryRow[]>([])
  const [exceptionsLoading, setExceptionsLoading] = useState(false)
  const [exceptionsError, setExceptionsError] = useState('')
  const [codSubmissions, setCodSubmissions] = useState<CodSubmissionRow[]>([])
  const [codSubmissionsLoading, setCodSubmissionsLoading] = useState(false)
  const [codSubmissionsError, setCodSubmissionsError] = useState('')
  const [codSettlements, setCodSettlements] = useState<CodDailySettlementAdminRow[]>([])
  const [codDiscrepancies, setCodDiscrepancies] = useState<CodDiscrepancyAdminRow[]>([])
  const [riderAnalytics, setRiderAnalytics] = useState<Awaited<ReturnType<typeof getRiderAnalytics>>['analytics'] | null>(null)
  const [riderAnalyticsLoading, setRiderAnalyticsLoading] = useState(false)
  const [riderAnalyticsError, setRiderAnalyticsError] = useState('')
  const [riderReviews, setRiderReviews] = useState<AdminRiderReviewRow[]>([])
  const [riderOffers, setRiderOffers] = useState<AdminRiderOfferRow[]>([])
  const [riderEarnings, setRiderEarnings] = useState<AdminRiderEarningsPayload | null>(null)
  const [phase4Loading, setPhase4Loading] = useState(false)
  const [phase4Error, setPhase4Error] = useState('')
  const [payoutConfig, setPayoutConfig] = useState<RiderPayoutConfig | null>(null)
  const [payoutConfigBusy, setPayoutConfigBusy] = useState(false)
  const [payoutEnabled, setPayoutEnabled] = useState(false)
  const [payoutFixed, setPayoutFixed] = useState('0')
  const [payoutPercent, setPayoutPercent] = useState('0')

  const loadRiders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      // Always load full directory; filters/pagination are client-side for dashboard stats.
      const list = await listAdminRiders({
        status: 'all',
        storeId: activeStoreId || undefined,
      })
      setRiders(list)
    } catch (err) {
      setRiders([])
      setError(err instanceof Error ? err.message : 'Could not load riders')
    } finally {
      setLoading(false)
    }
  }, [activeStoreId])

  const [dashboardRefreshError, setDashboardRefreshError] = useState('')
  const refreshRiderPage = useCallback(async () => {
    setDashboardRefreshError('')
    const [, dashboard] = await Promise.allSettled([loadRiders(), reload()])
    if (dashboard.status === 'rejected') {
      setDashboardRefreshError(
        dashboard.reason instanceof Error ? dashboard.reason.message : 'Could not refresh dashboard data',
      )
    }
  }, [loadRiders, reload])

  useEffect(() => {
    void loadRiders()
  }, [loadRiders])

  useEffect(() => {
    setPage(1)
  }, [query, riderFilter, hub])

  useEffect(() => {
    if (!createForm.storeId) {
      setCreateForm((prev) => ({
        ...prev,
        storeId: activeStoreId || pharmacies[0]?.id || '',
      }))
    }
  }, [activeStoreId, pharmacies, createForm.storeId])

  const filteredRiders = useMemo(() => {
    let rows = riders
    if (riderFilter === 'pending' || riderFilter === 'approved' || riderFilter === 'rejected') {
      rows = rows.filter((item) => item.approvalStatus === riderFilter)
    }
    if (riderFilter === 'active') rows = rows.filter((item) => item.approvalStatus === 'approved' && item.active)
    if (riderFilter === 'available') {
      rows = rows.filter(
        (item) =>
          item.approvalStatus === 'approved' &&
          item.active &&
          !item.isDelivering &&
          !item.currentOrderNumber,
      )
    }
    if (riderFilter === 'inactive') {
      rows = rows.filter((item) => item.approvalStatus === 'approved' && !item.active)
    }
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((rider) =>
      `${rider.name} ${rider.email ?? ''} ${rider.phone} ${rider.storeName ?? ''} ${
        rider.currentOrderNumber ?? ''
      }`
        .toLowerCase()
        .includes(q),
    )
  }, [riders, riderFilter, query])

  const pagedRiders = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return filteredRiders.slice(start, start + PAGE_SIZE)
  }, [filteredRiders, page])

  const pageCount = Math.max(1, Math.ceil(filteredRiders.length / PAGE_SIZE))

  const selected = useMemo(
    () => filteredRiders.find((item) => item.id === selectedId) ?? riders.find((item) => item.id === selectedId) ?? null,
    [filteredRiders, riders, selectedId],
  )

  const stats = useMemo(() => {
    const all = riders
    const approved = all.filter((item) => item.approvalStatus === 'approved')
    return {
      total: all.length,
      pending: all.filter((item) => item.approvalStatus === 'pending').length,
      approved: approved.length,
      rejected: all.filter((item) => item.approvalStatus === 'rejected').length,
      delivering: all.filter((item) => item.isDelivering).length,
      available: approved.filter((item) => item.active && !item.isDelivering && !item.currentOrderNumber).length,
    }
  }, [riders])

  const boardGroups = useMemo(() => {
    const map: Record<DeliveryBoardColumn, AdminOrder[]> = {
      awaiting: [],
      assigned: [],
      accepted: [],
      in_transit: [],
      delivered: [],
      reassign: [],
    }
    for (const order of orders) {
      const column = boardColumnForOrder(order)
      if (column) map[column].push(order)
    }
    return map
  }, [orders])

  const assignmentOrders = useMemo(() => {
    return orders
      .filter((order) => order.status !== 'cancelled')
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  }, [orders])

  const codOrders = useMemo(() => {
    const rows = orders.filter((order) => isCodOrder(order))
    const q = codQuery.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((order) =>
      `${order.id} ${order.customerName} ${order.riderName ?? ''} ${order.pharmacyName}`
        .toLowerCase()
        .includes(q),
    )
  }, [orders, codQuery])

  const loadPayoutConfig = useCallback(async () => {
    try {
      const res = await getRiderPayoutConfig()
      setPayoutConfig(res.config)
      setPayoutEnabled(res.config.enabled)
      setPayoutFixed(String(res.config.fixedPerDelivery))
      setPayoutPercent(String(res.config.percentOfDeliveryFee))
    } catch {
      /* optional for restricted staff */
    }
  }, [])

  useEffect(() => {
    if (hub === 'overview' && canReconcileCod) void loadPayoutConfig()
  }, [hub, canReconcileCod, loadPayoutConfig])

  const loadRiderPhase4 = useCallback(async (riderId: string) => {
    const request = ++phase4Request.current
    const current = () => selectedIdRef.current === riderId && phase4Request.current === request
    if (!current()) return
    setPhase4Loading(true)
    setPhase4Error('')
    try {
      const [revRes, offRes, earnRes] = await Promise.all([
        getRiderReviews(riderId, 1, 20),
        getRiderOffers(riderId),
        getRiderEarnings(riderId, 1, 20),
      ])
      if (!current()) return
      setRiderReviews(revRes.reviews ?? [])
      setRiderOffers(offRes.offers ?? [])
      setRiderEarnings(earnRes)
    } catch (err) {
      if (current()) setPhase4Error(err instanceof Error ? err.message : 'Could not load rider reviews, offers, or earnings')
    } finally {
      if (current()) setPhase4Loading(false)
    }
  }, [])

  useEffect(() => {
    let current = true
    if (!selected) {
      setRiderAnalytics(null)
      setRiderAnalyticsError('')
      setRiderAnalyticsLoading(false)
      setRiderReviews([])
      setRiderOffers([])
      setRiderEarnings(null)
      setPhase4Error('')
      setPhase4Loading(false)
      return () => { current = false }
    }
    setRiderAnalyticsLoading(true)
    setRiderAnalyticsError('')
    void getRiderAnalytics(selected.id, 'month')
      .then((payload) => { if (current) setRiderAnalytics(payload.analytics) })
      .catch((err) => {
        if (!current) return
        setRiderAnalytics(null)
        setRiderAnalyticsError(err instanceof Error ? err.message : 'Could not load rider analytics')
      })
      .finally(() => { if (current) setRiderAnalyticsLoading(false) })
    void loadRiderPhase4(selected.id)
    setApproveStoreId(
      selected.storeId ||
        pharmacies.find((store) => store.name === selected.preferredStoreName)?.id ||
        activeStoreId ||
        pharmacies[0]?.id ||
        '',
    )
    setMakePrimary(false)
    setRejectReason(selected.rejectedReason || 'Documents were not accepted')
    return () => { current = false }
  }, [selected?.id, selected?.storeId, selected?.preferredStoreName, selected?.rejectedReason, pharmacies, activeStoreId])

  const loadExceptions = useCallback(async () => {
    setExceptionsLoading(true)
    setExceptionsError('')
    try {
      const issues = await listDeliveryIssues(activeStoreId || undefined)
      setExceptions(issues.exceptions)
      setFailedDeliveries(issues.failedDeliveries)
    } catch (err) {
      setExceptionsError(err instanceof Error ? err.message : 'Could not load exceptions')
      setExceptions([])
      setFailedDeliveries([])
    } finally {
      setExceptionsLoading(false)
    }
  }, [activeStoreId])

  useEffect(() => {
    if (hub === 'exceptions') void loadExceptions()
  }, [hub, loadExceptions])

  const loadCodSubmissionsList = useCallback(async () => {
    setCodSubmissionsLoading(true)
    setCodSubmissionsError('')
    try {
      const [rows, settlementRows, discRows] = await Promise.all([
        listCodSubmissions(activeStoreId || undefined),
        listCodSettlements(activeStoreId || undefined).catch(() => []),
        listCodDiscrepancies(activeStoreId || undefined).catch(() => []),
      ])
      setCodSubmissions(rows)
      setCodSettlements(settlementRows)
      setCodDiscrepancies(discRows)
    } catch (err) {
      setCodSubmissionsError(err instanceof Error ? err.message : 'Could not load COD submissions')
      setCodSubmissions([])
    } finally {
      setCodSubmissionsLoading(false)
    }
  }, [activeStoreId])

  useEffect(() => {
    if (hub === 'cod') void loadCodSubmissionsList()
  }, [hub, loadCodSubmissionsList])

  async function openRiderDetail(rider: AdminRider) {
    setSelectedId(rider.id)
    setDetailOpen(true)
    setDetailLoading(true)
    setDetailOrders([])
    try {
      const payload = await getAdminRiderDetail(rider.id)
      setDetailOrders(payload.orders ?? [])
      setRiders((prev) => prev.map((item) => (item.id === payload.rider.id ? { ...item, ...payload.rider } : item)))
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load rider detail')
    } finally {
      setDetailLoading(false)
    }
  }

  async function runApprove() {
    if (!selected || !approveStoreId) {
      notify('Choose a pharmacy before approving')
      return
    }
    setBusy(true)
    try {
      await approveAdminRider(selected.id, approveStoreId, makePrimary)
      notify(`${selected.name} approved`)
      setConfirmAction(null)
      setDetailOpen(false)
      setRiderFilter('approved')
      await loadRiders()
      await reload()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not approve rider')
    } finally {
      setBusy(false)
    }
  }

  async function runReject() {
    if (!selected) return
    const reason = rejectReason.trim()
    if (!reason) {
      notify('Enter a rejection reason')
      return
    }
    setBusy(true)
    try {
      await rejectAdminRider(selected.id, reason)
      notify(`${selected.name} rejected`)
      setConfirmAction(null)
      setDetailOpen(false)
      setRiderFilter('rejected')
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not reject rider')
    } finally {
      setBusy(false)
    }
  }

  async function runToggleActive() {
    if (!selected) return
    setBusy(true)
    try {
      await patchAdminRider(selected.id, { active: !selected.active })
      notify(selected.active ? `${selected.name} set inactive` : `${selected.name} set active`)
      setConfirmAction(null)
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update availability')
    } finally {
      setBusy(false)
    }
  }

  async function submitCreate() {
    const name = createForm.name.trim()
    const email = createForm.email.trim()
    const password = createForm.password
    const storeId = createForm.storeId
    if (!name || !email || !password || !storeId) {
      notify('Name, email, password, and store are required')
      return
    }
    if (password.length < 6) {
      notify('Password must be at least 6 characters')
      return
    }
    setBusy(true)
    try {
      await createAdminRider({
        storeId,
        name,
        email,
        password,
        phone: createForm.phone.trim() || undefined,
        vehicle: createForm.vehicle,
        notes: createForm.notes.trim() || undefined,
        requireApproval: true,
      })
      notify(`${name} created as pending — approve after document review`)
      setCreateOpen(false)
      setCreateForm({
        name: '',
        email: '',
        password: '',
        phone: '',
        vehicle: 'Bike',
        storeId: activeStoreId || pharmacies[0]?.id || '',
        notes: '',
      })
      setRiderFilter('pending')
      setHub('riders')
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create rider')
    } finally {
      setBusy(false)
    }
  }

  async function openAssign(order: AdminOrder) {
    setAssignOrderId(order.id)
    // Start empty on reassign so Confirm cannot resubmit the same rider (API 400).
    setAssignRiderId('')
    setAssignOpen(true)
    setStoreRiders([])
    try {
      const payload = await apiFetch(`/admin/orders/${encodeURIComponent(order.id)}/available-riders`)
      setStoreRiders((payload as { riders: Array<{ id: string; name: string; activeOrderCount: number }> }).riders)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load store riders')
    }
  }

  async function confirmAssign() {
    if (!assignOrderId || !assignRiderId) {
      notify('Select a rider')
      return
    }
    if (assignTarget?.riderId && assignRiderId === assignTarget.riderId) {
      notify('Choose a different rider to reassign')
      return
    }
    setAssignBusy(true)
    try {
      await assignOrderRider(assignOrderId, assignRiderId)
      notify(`Order ${assignOrderId} assigned`)
      setAssignOpen(false)
      await reload()
      await loadRiders()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Assignment failed')
    } finally {
      setAssignBusy(false)
    }
  }

  async function openPreview(title: string, url?: string) {
    if (!url) {
      notify('Document not uploaded')
      return
    }
    try {
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
      if (url.startsWith('http')) {
        setPreviewTitle(title)
        setPreviewMime('')
        setPreviewUrl(url)
        return
      }
      const { url: objectUrl, type } = await fetchPrivateObjectUrl(url)
      setPreviewTitle(title)
      setPreviewMime(type)
      setPreviewUrl(objectUrl)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open document')
    }
  }

  const assignTarget = assignmentOrders.find((order) => order.id === assignOrderId) ?? null

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Rider Management &amp; Delivery</h1>
          <p className="sub">
            Approve riders, assign deliveries, monitor the board, and review COD collections
            {activeStore ? (
              <>
                {' '}
                · workspace <strong>{activeStore.name}</strong>
              </>
            ) : null}
            .
          </p>
        </div>
        <div className="btn-row">
          <button className="btn-soft" type="button" onClick={() => void refreshRiderPage()}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="btn" type="button" onClick={() => setCreateOpen(true)}>
            <Plus size={15} /> Add rider
          </button>
        </div>
      </div>

      {dashboardRefreshError ? (
        <div className="card" role="status">
          <p className="sub">Dashboard refresh unavailable. {dashboardRefreshError}</p>
          <button className="btn-soft" type="button" onClick={() => void refreshRiderPage()}>
            Retry dashboard refresh
          </button>
        </div>
      ) : null}

      <div className="hub-tabs" role="tablist" aria-label="Rider management sections">
        {(
          [
            ['overview', 'Overview', LayoutIcon],
            ['map', 'Tracking map', MapPin],
            ['riders', 'Riders', Bike],
            ['assignments', 'Assignments', Package],
            ['board', 'Delivery board', Truck],
            ['exceptions', 'Exceptions', AlertTriangle],
            ['cod', 'COD', Wallet],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={hub === id}
            className={hub === id ? 'hub-tab is-on' : 'hub-tab'}
            onClick={() => setHub(id)}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {hub === 'overview' ? (
        <>
          <OverviewSection
            stats={stats}
            boardGroups={boardGroups}
            loading={loading}
            error={error}
            onOpenRiders={(filter) => {
              setRiderFilter(filter)
              setHub('riders')
            }}
            onOpenBoard={() => setHub('board')}
            onRetry={() => void loadRiders()}
          />
          <RiderTrackingMap
            riders={riders}
            stores={snapshot?.pharmacies ?? []}
            onSelectRider={(riderId) => {
              const found = riders.find((r) => r.id === riderId)
              if (found) void openRiderDetail(found)
            }}
            onRefresh={() => void loadRiders()}
            refreshing={loading}
          />
        </>
      ) : null}

      {hub === 'map' ? (
        <RiderTrackingMap
          riders={riders}
          stores={snapshot?.pharmacies ?? []}
          onSelectRider={(riderId) => {
            const found = riders.find((r) => r.id === riderId)
            if (found) void openRiderDetail(found)
          }}
          onRefresh={() => void loadRiders()}
          refreshing={loading}
        />
      ) : null}

      {hub === 'riders' ? (
        <>
          <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            {(
              [
                ['all', 'All'],
                ['pending', 'Pending'],
                ['approved', 'Approved'],
                ['rejected', 'Rejected'],
                ['active', 'Active'],
                ['inactive', 'Inactive'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={riderFilter === id ? 'btn-dark' : 'btn-soft'}
                onClick={() => setRiderFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="toolbar">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email, phone, order…"
              aria-label="Search riders"
            />
            <span className="count-pill">{filteredRiders.length} shown</span>
          </div>

          {loading ? <div className="empty">Loading riders…</div> : null}
          {!loading && error ? (
            <div className="empty">
              <p className="sub" style={{ color: 'var(--bad)' }}>
                {error}
              </p>
              <button className="btn-soft" type="button" onClick={() => void loadRiders()}>
                Try again
              </button>
            </div>
          ) : null}
          {!loading && !error && filteredRiders.length === 0 ? (
            <div className="empty">No riders match this filter.</div>
          ) : null}

          {!loading && !error && filteredRiders.length > 0 ? (
            <div className="card table-wrap">
              <table className="table-static">
                <thead>
                  <tr>
                    <th>Rider</th>
                    <th>Contact</th>
                    <th>Store</th>
                    <th>Status</th>
                    <th>Availability</th>
                    <th>Current order</th>
                    <th>Registered</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pagedRiders.map((rider) => (
                    <tr key={rider.id}>
                      <td>
                        <strong>{rider.name}</strong>
                        <div className="sub">{rider.vehicle || 'Bike'}</div>
                      </td>
                      <td>
                        <div>{rider.email || '—'}</div>
                        <div className="sub">{rider.phone || '—'}</div>
                      </td>
                      <td>{rider.storeName || rider.preferredStoreName || '—'}</td>
                      <td>
                        <span className={rider.approvalStatus === 'approved' ? 'tag on' : 'tag'}>
                          {approvalLabel(rider.approvalStatus)}
                        </span>
                      </td>
                      <td>
                        {rider.approvalStatus !== 'approved'
                          ? '—'
                          : !rider.active
                            ? 'Inactive'
                            : rider.isDelivering || rider.currentOrderNumber
                              ? 'Assigned'
                              : 'Available'}
                      </td>
                      <td>{rider.currentOrderNumber || '—'}</td>
                      <td>{rider.createdAt ? formatWhen(rider.createdAt) : '—'}</td>
                      <td>
                        <button className="btn-soft" type="button" onClick={() => void openRiderDetail(rider)}>
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
                <button className="btn-soft" type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                <span className="sub">
                  Page {page} / {pageCount}
                </span>
                <button
                  className="btn-soft"
                  type="button"
                  disabled={page >= pageCount}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}

          {canReconcileCod ? (
            <div className="card" style={{ marginTop: 16 }}>
              <div className="block-head" style={{ marginBottom: 8 }}>
                <div>
                  <h4 style={{ margin: 0 }}>Rider payout configuration</h4>
                  <p className="sub" style={{ margin: '4px 0 0' }}>
                    {payoutConfig?.configured
                      ? `Active: ${money(payoutConfig.fixedPerDelivery)} fixed + ${payoutConfig.percentOfDeliveryFee}% of delivery fee`
                      : 'Unconfigured — earnings entries remain disabled until Super Admin configures payout rules.'}
                  </p>
                </div>
                <span className={`tag ${payoutConfig?.configured ? 'on' : ''}`}>
                  {payoutConfig?.configured ? 'Configured' : 'Unconfigured'}
                </span>
              </div>
              {isSuperAdmin ? (
                <div className="form-grid" style={{ alignItems: 'end', gap: 10 }}>
                  <label className="check-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={payoutEnabled}
                      onChange={(e) => setPayoutEnabled(e.target.checked)}
                    />
                    <span>Enable payout rules</span>
                  </label>
                  <label>
                    <span className="sub">Fixed per delivery</span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      step="0.01"
                      value={payoutFixed}
                      onChange={(e) => setPayoutFixed(e.target.value)}
                    />
                  </label>
                  <label>
                    <span className="sub">% of delivery fee</span>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={payoutPercent}
                      onChange={(e) => setPayoutPercent(e.target.value)}
                    />
                  </label>
                  <button
                    className="btn-primary"
                    type="button"
                    disabled={payoutConfigBusy}
                    onClick={async () => {
                      setPayoutConfigBusy(true)
                      try {
                        const res = await updateRiderPayoutConfig({
                          enabled: payoutEnabled,
                          fixedPerDelivery: Number(payoutFixed) || 0,
                          percentOfDeliveryFee: Number(payoutPercent) || 0,
                        })
                        setPayoutConfig(res.config)
                        notify(res.config.configured ? 'Rider payout configuration saved' : 'Rider payout rules disabled')
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Could not update payout configuration')
                      } finally {
                        setPayoutConfigBusy(false)
                      }
                    }}
                  >
                    {payoutConfigBusy ? 'Saving…' : 'Save payout rules'}
                  </button>
                </div>
              ) : (
                <p className="sub">Only Super Admin can modify global rider payout configuration.</p>
              )}
            </div>
          ) : null}
        </>
      ) : null}

      {hub === 'assignments' ? (
        <AssignmentsSection
          orders={assignmentOrders}
          onAssign={(order) => void openAssign(order)}
        />
      ) : null}

      {hub === 'board' ? (
        <BoardSection
          boardGroups={boardGroups}
          boardFilter={boardFilter}
          setBoardFilter={setBoardFilter}
          onAssign={(order) => void openAssign(order)}
        />
      ) : null}

      {hub === 'exceptions' ? (
        <ExceptionsSection
          rows={exceptions}
          failedDeliveries={failedDeliveries}
          riders={riders}
          loading={exceptionsLoading}
          error={exceptionsError}
          onRetry={() => void loadExceptions()}
          onConfirmReturn={async (row) => {
            const rawCond = window.prompt(
              `Confirm pharmacy return for ${row.orderNumber}. Condition (intact, damaged, partial):`,
              'intact',
            )
            if (!rawCond) return
            const cond = rawCond.trim().toLowerCase()
            if (cond !== 'intact' && cond !== 'damaged' && cond !== 'partial') {
              notify('Enter intact, damaged, or partial')
              return
            }
            const note = window.prompt('Return receipt note (optional):', row.deliveryReturnNote || '') ?? ''
            const items: Array<{ orderItemId: string; quantity: number; batchNumber?: string }> = []
            if (cond !== 'damaged') {
              for (const item of row.items) {
                const input = cond === 'partial'
                  ? window.prompt(`Sellable units returned for ${item.name} (0–${item.quantity}):`, '0')
                  : String(item.quantity)
                if (input === null) return
                const quantity = Number(input)
                if (!Number.isInteger(quantity) || quantity < 0 || quantity > item.quantity) {
                  notify('Enter a valid returned quantity')
                  return
                }
                if (!quantity) continue
                const batch = item.requiresBatch ? window.prompt(`Returned batch number for ${item.name}:`) : undefined
                if (item.requiresBatch && !batch?.trim()) return
                items.push({ orderItemId: item.id, quantity, batchNumber: batch?.trim() })
              }
              if (!items.length) { notify('Enter at least one sellable returned unit'); return }
            }
            try {
              const res = await confirmReturnReceipt(row.orderNumber, {
                condition: cond,
                restock: cond !== 'damaged',
                note: note.trim() || undefined,
                items,
              })
              notify(
                `Return confirmed for ${row.orderNumber} (${res.condition})${res.restocked ? ` · Restocked ${res.restockedUnits} unit(s)` : ''}`,
              )
              await loadExceptions()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not confirm return')
            }
          }}
          onRetryDelivery={async (row) => {
            const note = window.prompt(
              `Approve delivery retry for ${row.orderNumber} (reason/instructions):`,
              'Customer confirmed availability — retry delivery',
            )
            if (!note || note.trim().length < 3) return
            const storeRiders = riders.filter(
              (r) => r.storeId === row.storeId && r.active && r.approvalStatus === 'approved',
            )
            let chosenRiderId: string | undefined
            if (storeRiders.length > 0) {
              const list = storeRiders.map((r, i) => `${i + 1}. ${r.name}`).join('\n')
              const pick = window.prompt(
                `Optional: enter rider number to reassign (leave blank to keep ${row.riderName || 'current'}):\n${list}`,
                '',
              )
              if (pick && pick.trim()) {
                const idx = Number(pick.trim()) - 1
                if (!Number.isInteger(idx) || idx < 0 || idx >= storeRiders.length) {
                  notify('Invalid rider selection')
                  return
                }
                chosenRiderId = storeRiders[idx].id
              }
            }
            try {
              const res = await retryFailedDelivery(row.orderNumber, {
                targetStatus: chosenRiderId || row.riderId ? 'out_for_delivery' : 'preparing',
                riderId: chosenRiderId,
                note: note.trim(),
              })
              notify(`Retry #${res.attemptNumber} approved for ${row.orderNumber} (${res.status})`)
              await loadExceptions()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not approve retry')
            }
          }}
          onAssign={(row) => {
            const orderNumber = row.orderNumber
            const order = orders.find((item) => item.id === orderNumber)
            if (order) {
              void openAssign(order)
              return
            }
            const fromSnapshot = (snapshot?.orders ?? []).find((item) => item.id === orderNumber)
            if (fromSnapshot && isDeliveryOrder(fromSnapshot)) {
              void openAssign(fromSnapshot)
              return
            }
            // Exception rows carry enough identity to open reassignment even when the board
            // snapshot is stale or filtered away from this order.
            void openAssign({
              id: orderNumber,
              customerId: '',
              customerName: row.customerName || 'Customer',
              customerPhone: row.customerPhone || '',
              pharmacyId: row.storeId,
              pharmacyName: '',
              riderId: row.riderId || row.reportedRiderId || null,
              riderName: row.riderName || null,
              itemSummary: row.detail || 'Delivery exception',
              total: 0,
              status: (row.orderStatus as AdminOrder['status']) || 'out_for_delivery',
              channel: 'app',
              addressLine: row.addressLine || '',
              createdAt: row.createdAt,
            })
          }}
          onAcknowledge={async (row) => {
            const note = window.prompt(
              `Acknowledge exception for ${row.orderNumber} (does not mark delivered)`,
              'Reviewed — following up with rider/customer',
            )
            if (!note || note.trim().length < 3) return
            try {
              await acknowledgeDeliveryException(row.orderNumber, note.trim(), row.id)
              notify(`Exception acknowledged for ${row.orderNumber}`)
              await loadExceptions()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not acknowledge exception')
            }
          }}
        />
      ) : null}

      {hub === 'cod' ? (
        <CodSection
          orders={codOrders}
          query={codQuery}
          setQuery={setCodQuery}
          submissions={codSubmissions}
          settlements={codSettlements}
          discrepancies={codDiscrepancies}
          submissionsLoading={codSubmissionsLoading}
          submissionsError={codSubmissionsError}
          canDecide={canReconcileCod}
          onRetrySubmissions={() => void loadCodSubmissionsList()}
          onReconcile={async (row) => {
            if (!canReconcileCod) {
              notify('Your role cannot reconcile COD cash')
              return
            }
            const raw = window.prompt(
              `Verified cash amount for ${row.reference} (submitted ${money(row.amount)})`,
              String(row.amount),
            )
            if (raw == null) return
            const verifiedAmount = Number(raw)
            if (!Number.isFinite(verifiedAmount)) {
              notify('Enter a valid verified amount')
              return
            }
            const note =
              window.prompt('Reconciliation note (optional)', 'Cash counted and matched') || undefined
            try {
              await reconcileCodSubmission(row.id, { verifiedAmount, note, action: 'reconcile' })
              notify(`Reconciled ${row.reference}`)
              await loadCodSubmissionsList()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not reconcile submission')
            }
          }}
          onReject={async (row) => {
            if (!canReconcileCod) {
              notify('Your role cannot reject COD cash')
              return
            }
            const reason = window.prompt(
              `Rejection reason for ${row.reference} (required)`,
              '',
            )
            if (reason == null) return
            const trimmed = reason.trim()
            if (trimmed.length < 3) {
              notify('Enter a meaningful rejection reason')
              return
            }
            try {
              await reconcileCodSubmission(row.id, {
                verifiedAmount: 0,
                note: trimmed,
                action: 'reject',
              })
              notify(`Rejected ${row.reference}`)
              await loadCodSubmissionsList()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not reject submission')
            }
          }}
          onReviewSettlement={async (row, action) => {
            if (!canReconcileCod) {
              notify('Your role cannot review COD settlements')
              return
            }
            const note =
              action === 'reject'
                ? window.prompt(`Rejection note for ${row.reference} (required)`, '')
                : window.prompt(`Approval note for ${row.reference} (optional)`, 'Verified')
            if (action === 'reject' && (!note || note.trim().length < 3)) {
              notify('Enter a rejection note (at least 3 characters)')
              return
            }
            if (note === null && action === 'reject') return
            try {
              await reviewCodSettlement(row.id, { action, note: note?.trim() || undefined })
              notify(`Settlement ${row.reference} ${action === 'approve' ? 'approved' : 'rejected'}`)
              await loadCodSubmissionsList()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not review settlement')
            }
          }}
          onReviewDiscrepancy={async (row, status) => {
            if (!canReconcileCod) {
              notify('Your role cannot review COD discrepancies')
              return
            }
            const adminNote = window.prompt(`Review note for ${row.reference} (${status})`, '')
            if (!adminNote || adminNote.trim().length < 3) {
              notify('Enter a review note (at least 3 characters)')
              return
            }
            try {
              await reviewCodDiscrepancy(row.id, { status, adminNote: adminNote.trim() })
              notify(`Discrepancy ${row.reference} marked ${status}`)
              await loadCodSubmissionsList()
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not update discrepancy')
            }
          }}
          onPreviewEvidence={(id, title) => openPreview(`/admin/cod/discrepancies/${encodeURIComponent(id)}/evidence`, title)}
        />
      ) : null}

      <Modal
        open={detailOpen && Boolean(selected)}
        wide
        title={selected?.name || 'Rider'}
        subtitle="Profile, documents, assignments, and history"
        onClose={() => setDetailOpen(false)}
      >
        {selected ? (
          <RiderDetailBody
            rider={selected}
            orders={detailOrders}
            loading={detailLoading}
            pharmacies={pharmacies}
            approveStoreId={approveStoreId}
            setApproveStoreId={setApproveStoreId}
            makePrimary={makePrimary}
            setMakePrimary={setMakePrimary}
            rejectReason={rejectReason}
            setRejectReason={setRejectReason}
            busy={busy}
            onPreview={openPreview}
            onAskApprove={() => setConfirmAction('approve')}
            onAskReject={() => setConfirmAction('reject')}
            onAskToggle={() => setConfirmAction('toggle')}
            analytics={riderAnalytics}
            analyticsLoading={riderAnalyticsLoading}
            analyticsError={riderAnalyticsError}
            reviews={riderReviews}
            offers={riderOffers}
            earnings={riderEarnings}
            phase4Loading={phase4Loading}
            phase4Error={phase4Error}
            canManagePayouts={canReconcileCod}
            onModerateReview={async (reviewId, status) => {
              const note = window.prompt(`Moderation note (${status}):`, 'Moderated by admin')
              if (!note || note.trim().length < 2) return
              try {
                await moderateRiderReview(reviewId, status, note.trim())
                notify(`Review marked ${status}`)
                await loadRiderPhase4(selected.id)
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Could not moderate review')
              }
            }}
            onApproveEarning={async (entryId) => {
              try {
                await approveRiderEarning(entryId)
                notify('Earning approved')
                await loadRiderPhase4(selected.id)
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Could not approve earning')
              }
            }}
            onMarkPayable={async (entryId) => {
              try {
                await markRiderEarningPayable(entryId)
                notify('Earning marked payable')
                await loadRiderPhase4(selected.id)
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Could not mark earning payable')
              }
            }}
            onCreatePayout={async (payableEntries: AdminRiderEarningEntry[]) => {
              if (payableEntries.length === 0) return
              const total = Math.round(payableEntries.reduce((s, e) => s + e.netAmount, 0) * 100) / 100
              const currency = payableEntries[0].currency || 'PKR'
              const note = window.prompt(`Create payout for ${payableEntries.length} payable entries (${money(total)})? Optional note:`, '') ?? ''
              try {
                await createRiderPayout(selected.id, {
                  amount: total,
                  currency,
                  note: note.trim() || undefined,
                  entryIds: payableEntries.map((e) => e.id),
                })
                notify(`Created payout for ${money(total)}`)
                await loadRiderPhase4(selected.id)
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Could not create payout')
              }
            }}
            onApprovePayout={async (payoutId) => {
              try {
                await approveRiderPayout(payoutId)
                notify('Payout approved')
                await loadRiderPhase4(selected.id)
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Could not approve payout')
              }
            }}
            onConfirmPayout={async (payoutId) => {
              const method = window.prompt('Payment method (e.g. bank_transfer, cash):', 'bank_transfer')
              if (!method || !method.trim()) return
              const reference = window.prompt('Transaction / voucher reference:', '')
              if (!reference || !reference.trim()) return
              try {
                await confirmRiderPayout(payoutId, { method: method.trim(), reference: reference.trim() })
                notify('Payout confirmed as paid')
                await loadRiderPhase4(selected.id)
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Could not confirm payout')
              }
            }}
          />
        ) : null}
      </Modal>

      <Modal
        open={Boolean(previewUrl)}
        title={previewTitle || 'Document'}
        onClose={() => {
          if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl)
          setPreviewUrl('')
          setPreviewMime('')
        }}
      >
        {previewUrl ? (
          previewMime === 'application/pdf' || previewUrl.toLowerCase().endsWith('.pdf') ? (
            <iframe title={previewTitle} src={previewUrl} style={{ width: '100%', height: 480, border: 0 }} />
          ) : (
            <img src={previewUrl} alt={previewTitle} style={{ width: '100%', borderRadius: 12 }} />
          )
        ) : null}
      </Modal>

      <Modal
        open={createOpen}
        title="Add rider"
        subtitle="Creates a pending rider with login credentials. Approve after you verify identity documents."
        onClose={() => setCreateOpen(false)}
      >
        <div className="split-2">
          <label className="field">
            Full name
            <input
              value={createForm.name}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </label>
          <label className="field">
            Phone
            <input
              value={createForm.phone}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, phone: e.target.value }))}
            />
          </label>
          <label className="field">
            Email (login)
            <input
              type="email"
              value={createForm.email}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, email: e.target.value }))}
            />
          </label>
          <label className="field">
            Temporary password
            <input
              type="password"
              value={createForm.password}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, password: e.target.value }))}
            />
          </label>
          <label className="field">
            Store
            <select
              value={createForm.storeId}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, storeId: e.target.value }))}
            >
              <option value="">Select pharmacy</option>
              {pharmacies.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Vehicle
            <select
              value={createForm.vehicle}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, vehicle: e.target.value }))}
            >
              {['Bike', 'Scooter', 'Car', 'Walk'].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field" style={{ marginTop: 10 }}>
          Notes
          <textarea
            rows={3}
            value={createForm.notes}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, notes: e.target.value }))}
          />
        </label>
        <p className="sub" style={{ marginTop: 8 }}>
          Identity documents are still required via Rider App registration or existing application uploads before
          approval when available. This admin create path always starts as <strong>pending</strong>.
        </p>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setCreateOpen(false)}>
            Cancel
          </button>
          <button className="btn" type="button" disabled={busy} onClick={() => void submitCreate()}>
            Create pending rider
          </button>
        </div>
      </Modal>

      <Modal
        open={assignOpen}
        title={assignTarget?.riderId ? 'Reassign rider' : 'Assign rider'}
        subtitle={assignTarget ? `Order ${assignTarget.id} · ${assignTarget.pharmacyName}` : ''}
        onClose={() => setAssignOpen(false)}
      >
        {assignTarget ? (
          <>
            <p className="sub">
              {assignTarget.customerName} · {assignTarget.addressLine || 'No address'} ·{' '}
              {money(assignTarget.total)}
            </p>
            <label className="field" style={{ marginTop: 12 }}>
              Available network riders
              <select value={assignRiderId} onChange={(e) => setAssignRiderId(e.target.value)}>
                <option value="">Select rider</option>
                {storeRiders.map((rider) => (
                  <option key={rider.id} value={rider.id}>
                    {rider.name}
                    {rider.activeOrderCount ? ` · ${rider.activeOrderCount} active orders` : ''}
                  </option>
                ))}
              </select>
            </label>
            {storeRiders.length === 0 ? (
              <p className="sub">No available network riders.</p>
            ) : null}
            <div className="modal-actions">
              <button className="btn-soft" type="button" onClick={() => setAssignOpen(false)}>
                Cancel
              </button>
              <button
                className="btn"
                type="button"
                disabled={
                  assignBusy ||
                  !assignRiderId ||
                  !canAssignOrReassignRider(assignTarget) ||
                  assignRiderId === (assignTarget.riderId || '')
                }
                onClick={() => void confirmAssign()}
              >
                Confirm {assignTarget.riderId ? 'reassignment' : 'assignment'}
              </button>
            </div>
          </>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(confirmAction)}
        title={
          confirmAction === 'approve'
            ? 'Approve rider?'
            : confirmAction === 'reject'
              ? 'Reject rider?'
              : 'Change availability?'
        }
        onClose={() => setConfirmAction(null)}
      >
        <p className="sub">
          {confirmAction === 'approve'
            ? `${selected?.name} will be able to sign in and receive deliveries for the selected store.`
            : confirmAction === 'reject'
              ? `${selected?.name} will be blocked from signing in.`
              : `${selected?.name} will be marked ${selected?.active ? 'inactive' : 'active'}.`}
        </p>
        <div className="modal-actions">
          <button className="btn-soft" type="button" onClick={() => setConfirmAction(null)}>
            Cancel
          </button>
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() =>
              void (confirmAction === 'approve'
                ? runApprove()
                : confirmAction === 'reject'
                  ? runReject()
                  : runToggleActive())
            }
          >
            Confirm
          </button>
        </div>
      </Modal>
    </>
  )
}

function LayoutIcon(props: { size?: number }) {
  return <ClipboardList {...props} />
}

function OverviewSection({
  stats,
  boardGroups,
  loading,
  error,
  onOpenRiders,
  onOpenBoard,
  onRetry,
}: {
  stats: {
    total: number
    pending: number
    approved: number
    rejected: number
    delivering: number
    available: number
  }
  boardGroups: Record<DeliveryBoardColumn, AdminOrder[]>
  loading: boolean
  error: string
  onOpenRiders: (filter: RiderFilter) => void
  onOpenBoard: () => void
  onRetry: () => void
}) {
  if (loading) return <div className="empty">Loading dashboard…</div>
  if (error) {
    return (
      <div className="empty">
        <p className="sub" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
        <button className="btn-soft" type="button" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }

  const cards = [
    { label: 'Total riders', value: stats.total, action: () => onOpenRiders('all') },
    { label: 'Pending approval', value: stats.pending, action: () => onOpenRiders('pending') },
    { label: 'Approved', value: stats.approved, action: () => onOpenRiders('approved') },
    { label: 'Rejected', value: stats.rejected, action: () => onOpenRiders('rejected') },
    { label: 'Currently delivering', value: stats.delivering, action: onOpenBoard },
    { label: 'Available', value: stats.available, action: () => onOpenRiders('available') },
  ]

  return (
    <>
      <div className="split-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
        {cards.map((card) => (
          <button
            key={card.label}
            type="button"
            className="card"
            style={{ textAlign: 'left', cursor: 'pointer' }}
            onClick={card.action}
          >
            <div className="sub">{card.label}</div>
            <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6 }}>{card.value}</div>
          </button>
        ))}
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="block-head">
          <h3>Orders needing attention</h3>
          <button className="btn-soft" type="button" onClick={onOpenBoard}>
            Open board
          </button>
        </div>
        <div className="btn-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <span className="count-pill">Awaiting {boardGroups.awaiting.length}</span>
          <span className="count-pill">Assigned {boardGroups.assigned.length}</span>
          <span className="count-pill">In transit {boardGroups.in_transit.length}</span>
          <span className="count-pill">Needs attention {boardGroups.reassign.length}</span>
        </div>
      </div>
    </>
  )
}

function AssignmentsSection({
  orders,
  onAssign,
}: {
  orders: AdminOrder[]
  onAssign: (order: AdminOrder) => void
}) {
  const [filter, setFilter] = useState<'all' | 'unassigned' | 'assigned' | 'progress' | 'delivered'>('unassigned')

  const rows = useMemo(() => {
    return orders.filter((order) => {
      if (filter === 'unassigned') return needsRiderAssignment(order)
      if (filter === 'assigned') return order.status === 'placed' && Boolean(order.riderId)
      if (filter === 'progress') {
        return order.status === 'preparing' || order.status === 'out_for_delivery'
      }
      if (filter === 'delivered') return order.status === 'delivered'
      return true
    })
  }, [orders, filter])

  return (
    <>
      <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        {(
          [
            ['unassigned', 'Unassigned'],
            ['assigned', 'Assigned'],
            ['progress', 'In progress'],
            ['delivered', 'Delivered'],
            ['all', 'All delivery'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={filter === id ? 'btn-dark' : 'btn-soft'}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? <div className="empty">No orders in this assignment view.</div> : null}

      {rows.length > 0 ? (
        <div className="card table-wrap">
          <table className="table-static">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Store</th>
                <th>Address</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Rider</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => (
                <tr key={order.id}>
                  <td>
                    <strong>{order.id}</strong>
                  </td>
                  <td>
                    {order.customerName}
                    <div className="sub">{order.customerPhone || '—'}</div>
                  </td>
                  <td>{order.pharmacyName}</td>
                  <td>{order.addressLine || '—'}</td>
                  <td>{money(order.total)}</td>
                  <td>
                    {order.paymentLabel || '—'}
                    <div className="sub">{order.paymentStatus || ''}</div>
                  </td>
                  <td>{order.riderName || 'Unassigned'}</td>
                  <td>
                    <span className={statusBadgeClass(order.status)}>{orderLabel(order.status)}</span>
                  </td>
                  <td>
                    {canAssignOrReassignRider(order) ? (
                      <button className="btn-soft" type="button" onClick={() => onAssign(order)}>
                        {order.riderId ? 'Reassign' : 'Assign'}
                      </button>
                    ) : (
                      <span className="sub">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  )
}

function BoardSection({
  boardGroups,
  boardFilter,
  setBoardFilter,
  onAssign,
}: {
  boardGroups: Record<DeliveryBoardColumn, AdminOrder[]>
  boardFilter: DeliveryBoardColumn | 'all'
  setBoardFilter: (value: DeliveryBoardColumn | 'all') => void
  onAssign: (order: AdminOrder) => void
}) {
  const columns =
    boardFilter === 'all' ? BOARD_COLUMNS : BOARD_COLUMNS.filter((column) => column.id === boardFilter)

  return (
    <>
      <div className="btn-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={boardFilter === 'all' ? 'btn-dark' : 'btn-soft'}
          onClick={() => setBoardFilter('all')}
        >
          All columns
        </button>
        {BOARD_COLUMNS.map((column) => (
          <button
            key={column.id}
            type="button"
            className={boardFilter === column.id ? 'btn-dark' : 'btn-soft'}
            onClick={() => setBoardFilter(column.id)}
          >
            {column.title}
            <span className="count-pill" style={{ marginLeft: 8 }}>
              {boardGroups[column.id].length}
            </span>
          </button>
        ))}
      </div>

      <div className="board-grid">
        {columns.map((column) => (
          <div key={column.id} className="board-column">
            <div className="block-head">
              <div>
                <h3>{column.title}</h3>
                <p className="sub" style={{ margin: '4px 0 0' }}>
                  {column.hint}
                </p>
              </div>
              <span className="count-pill">{boardGroups[column.id].length}</span>
            </div>
            {boardGroups[column.id].length === 0 ? (
              <p className="sub">No orders</p>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {boardGroups[column.id].slice(0, 12).map((order) => (
                  <div key={order.id} className="board-order-card">
                    <strong>{order.id}</strong>
                    <div className="sub">
                      {order.customerName} · {order.pharmacyName}
                    </div>
                    <div className="sub">{order.riderName || 'No rider'} · {orderLabel(order.status)}</div>
                    {canAssignOrReassignRider(order) ? (
                      <button
                        className="btn-soft"
                        type="button"
                        style={{ marginTop: 8 }}
                        onClick={() => onAssign(order)}
                      >
                        {order.riderId ? 'Reassign' : 'Assign'}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

function ExceptionsSection({
  rows,
  failedDeliveries,
  loading,
  error,
  onRetry,
  onAssign,
  onAcknowledge,
  onConfirmReturn,
  onRetryDelivery,
}: {
  rows: DeliveryExceptionRow[]
  failedDeliveries: FailedDeliveryRow[]
  riders: AdminRider[]
  loading: boolean
  error: string
  onRetry: () => void
  onAssign: (row: DeliveryExceptionRow) => void
  onAcknowledge: (row: DeliveryExceptionRow) => void
  onConfirmReturn: (row: FailedDeliveryRow) => void
  onRetryDelivery: (row: FailedDeliveryRow) => void
}) {
  return (
    <>
      <div className="block-head" style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Delivery exceptions</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Issues reported by riders. Acknowledge or reassign — never auto-marks delivered.
          </p>
        </div>
        <button className="btn-soft" type="button" onClick={onRetry}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      {loading ? <div className="empty">Loading exceptions…</div> : null}
      {!loading && error ? (
        <div className="empty">
          <p className="sub" style={{ color: 'var(--bad)' }}>
            {error}
          </p>
          <button className="btn-soft" type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <div className="empty">No delivery exceptions recorded.</div>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <div className="card table-wrap">
          <table className="table-static">
            <thead>
              <tr>
                <th>When</th>
                <th>Order</th>
                <th>Rider</th>
                <th>Customer</th>
                <th>Issue</th>
                <th>Order status</th>
                <th>Resolution</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatWhen(row.createdAt)}</td>
                  <td>
                    <strong>{row.orderNumber}</strong>
                    <div className="sub">{row.addressLine || '—'}</div>
                  </td>
                  <td>{row.riderName || row.actor || '—'}</td>
                  <td>
                    {row.customerName}
                    <div className="sub">{row.customerPhone || '—'}</div>
                  </td>
                  <td>
                    <div>{row.detail}</div>
                    {row.proofId || (row.lat != null && row.lng != null) ? (
                      <div className="sub" style={{ marginTop: 4 }}>
                        {row.proofId ? `Evidence: ${row.proofId}` : ''}
                        {row.proofId && row.lat != null && row.lng != null ? ' · ' : ''}
                        {row.lat != null && row.lng != null
                          ? `GPS: ${row.lat.toFixed(5)}, ${row.lng.toFixed(5)}`
                          : ''}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <span className={statusBadgeClass(row.orderStatus)}>{row.orderStatus}</span>
                  </td>
                  <td>
                    {row.resolution ? (
                      <>
                        <span className="tag on">{row.resolution.status}</span>
                        <div className="sub">
                          {row.resolution.actor}: {row.resolution.reason}
                        </div>
                      </>
                    ) : (
                      <span className="tag">open</span>
                    )}
                  </td>
                  <td>
                    <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                      {!row.resolution ? (
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => onAcknowledge(row)}
                        >
                          Acknowledge
                        </button>
                      ) : null}
                      {['placed', 'preparing', 'out_for_delivery'].includes(row.orderStatus) ? (
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => onAssign(row)}
                        >
                          Reassign
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="block-head" style={{ marginTop: 20, marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Failed deliveries & pharmacy returns</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Confirm return receipt to restock sellable items, or approve a delivery retry and reassign a rider.
          </p>
        </div>
      </div>
      {!loading && !error && failedDeliveries.length === 0 ? (
        <div className="empty">No failed or returned deliveries.</div>
      ) : null}
      {!loading && !error && failedDeliveries.length > 0 ? (
        <div className="card table-wrap">
          <table className="table-static">
            <thead>
              <tr>
                <th>Order</th>
                <th>Rider</th>
                <th>Customer</th>
                <th>Failure & evidence</th>
                <th>Return status</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {failedDeliveries.map((row) => (
                <tr key={row.orderNumber}>
                  <td>
                    <strong>{row.orderNumber}</strong>
                    <div className="sub">{row.addressLine || '—'}</div>
                  </td>
                  <td>{row.riderName || '—'}</td>
                  <td>
                    {row.customerName}
                    <div className="sub">{row.customerPhone || '—'}</div>
                  </td>
                  <td>
                    <div>{row.deliveryFailReason || '—'}</div>
                    <div className="sub">
                      Retries: {row.deliveryRetryCount} · Evidence: {row.proofs.length}
                    </div>
                  </td>
                  <td>
                    {row.deliveryReturnedAt ? (
                      <>
                        <span className="tag on">returned ({row.deliveryReturnCondition || 'intact'})</span>
                        <div className="sub">{formatWhen(row.deliveryReturnedAt)}</div>
                      </>
                    ) : row.deliveryReturnInitiatedAt ? (
                      <>
                        <span className="tag">return initiated</span>
                        <div className="sub">
                          {formatWhen(row.deliveryReturnInitiatedAt)}
                          {row.deliveryReturnNote ? ` · ${row.deliveryReturnNote}` : ''}
                        </div>
                      </>
                    ) : (
                      <span className="tag">pending</span>
                    )}
                  </td>
                  <td>
                    <span className={statusBadgeClass(row.status)}>{row.status}</span>
                  </td>
                  <td>
                    {row.status === 'delivery_failed' ? (
                      <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => onConfirmReturn(row)}
                        >
                          Confirm return
                        </button>
                        <button
                          className="btn-soft"
                          type="button"
                          onClick={() => onRetryDelivery(row)}
                        >
                          Approve retry
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  )
}
function CodSection({
  orders,
  query,
  setQuery,
  submissions,
  settlements,
  discrepancies,
  submissionsLoading,
  submissionsError,
  canDecide,
  onRetrySubmissions,
  onReconcile,
  onReject,
  onReviewSettlement,
  onReviewDiscrepancy,
  onPreviewEvidence,
}: {
  orders: AdminOrder[]
  query: string
  setQuery: (value: string) => void
  submissions: CodSubmissionRow[]
  settlements: CodDailySettlementAdminRow[]
  discrepancies: CodDiscrepancyAdminRow[]
  submissionsLoading: boolean
  submissionsError: string
  canDecide: boolean
  onRetrySubmissions: () => void
  onReconcile: (row: CodSubmissionRow) => void
  onReject: (row: CodSubmissionRow) => void
  onReviewSettlement: (row: CodDailySettlementAdminRow, action: 'approve' | 'reject') => void
  onReviewDiscrepancy: (row: CodDiscrepancyAdminRow, status: 'reviewed' | 'resolved' | 'rejected') => void
  onPreviewEvidence: (id: string, title: string) => void
}) {
  return (
    <>
      <div className="block-head" style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Cash submissions</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Rider handovers of collected COD. Verify amounts explicitly — nothing auto-reconciles.
          </p>
        </div>
        <button className="btn-soft" type="button" onClick={onRetrySubmissions}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      {submissionsLoading ? <div className="empty">Loading submissions…</div> : null}
      {!submissionsLoading && submissionsError ? (
        <div className="empty">
          <p className="sub" style={{ color: 'var(--bad)' }}>
            {submissionsError}
          </p>
          <button className="btn-soft" type="button" onClick={onRetrySubmissions}>
            Try again
          </button>
        </div>
      ) : null}
      {!submissionsLoading && !submissionsError && submissions.length === 0 ? (
        <div className="empty">No COD cash submissions yet.</div>
      ) : null}
      {!submissionsLoading && !submissionsError && submissions.length > 0 ? (
        <div className="card table-wrap" style={{ marginBottom: 20 }}>
          <table className="table-static">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Rider</th>
                <th>Orders</th>
                <th>Submitted</th>
                <th>Verified</th>
                <th>Discrepancy</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {submissions.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.reference}</strong>
                    <div className="sub">{formatWhen(row.createdAt)}</div>
                  </td>
                  <td>
                    {row.riderName}
                    <div className="sub">{row.storeName || ''}</div>
                  </td>
                  <td>{row.orderNumbers.join(', ')}</td>
                  <td>{money(row.amount)}</td>
                  <td>
                    {row.reconciliation ? money(row.reconciliation.verifiedAmount) : '—'}
                  </td>
                  <td>
                    {row.reconciliation ? money(row.reconciliation.discrepancy) : money(row.outstanding)}
                  </td>
                  <td>
                    <span
                      className={
                        row.status === 'reconciled'
                          ? 'tag on'
                          : row.status === 'rejected'
                            ? 'tag'
                            : 'tag'
                      }
                    >
                      {row.status}
                    </span>
                    {row.reconciliation ? (
                      <div className="sub">
                        {row.reconciliation.status}
                        {row.reconciliation.note
                          ? ` · ${row.reconciliation.note}`
                          : ''}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {row.status === 'pending' && canDecide ? (
                      <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                        <button className="btn-soft" type="button" onClick={() => onReconcile(row)}>
                          Reconcile
                        </button>
                        <button className="btn-soft" type="button" onClick={() => onReject(row)}>
                          Reject
                        </button>
                      </div>
                    ) : row.status === 'pending' && !canDecide ? (
                      <span className="sub">View only — manager/admin required</span>
                    ) : (
                      <span className="sub">
                        {row.status === 'rejected' && row.reconciliation?.note
                          ? row.reconciliation.note
                          : '—'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="block-head" style={{ marginBottom: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>Daily settlements</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            End-of-day COD close-out summaries submitted by riders.
          </p>
        </div>
      </div>
      {settlements.length === 0 ? (
        <div className="empty" style={{ marginBottom: 20 }}>No daily settlements yet.</div>
      ) : (
        <div className="card table-wrap" style={{ marginBottom: 20 }}>
          <table className="table-static">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Rider / Date</th>
                <th>Expected</th>
                <th>Collected</th>
                <th>Submitted</th>
                <th>Remaining</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {settlements.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.reference}</strong></td>
                  <td>
                    {s.riderName}
                    <div className="sub">{s.storeName || s.storeId}</div>
                    <div className="sub">{s.settlementDate} · {s.orderCount} orders</div>
                  </td>
                  <td>{money(s.expectedCod)}</td>
                  <td>{money(s.collectedCod)}</td>
                  <td>{money(s.submittedCash)}</td>
                  <td>{money(s.remainingCash)}</td>
                  <td><span className={s.status === 'approved' ? 'tag on' : 'tag'}>{s.status}</span></td>
                  <td>
                    {s.status === 'submitted' && canDecide ? (
                      <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                        <button className="btn-soft" type="button" onClick={() => onReviewSettlement(s, 'approve')}>Approve</button>
                        <button className="btn-soft" type="button" onClick={() => onReviewSettlement(s, 'reject')}>Reject</button>
                      </div>
                    ) : (
                      <span className="sub">{s.reviewNote || '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="block-head" style={{ marginBottom: 10 }}>
        <div>
          <h3 style={{ margin: 0 }}>Payment discrepancies</h3>
          <p className="sub" style={{ margin: '4px 0 0' }}>
            Categorized cash discrepancies reported by riders with optional evidence.
          </p>
        </div>
      </div>
      {discrepancies.length === 0 ? (
        <div className="empty" style={{ marginBottom: 20 }}>No payment discrepancies reported.</div>
      ) : (
        <div className="card table-wrap" style={{ marginBottom: 20 }}>
          <table className="table-static">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Rider / Category</th>
                <th>Explanation</th>
                <th>Evidence</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {discrepancies.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{d.reference}</strong>
                    <div className="sub">{d.orderNumber || d.submissionReference || '—'}</div>
                  </td>
                  <td>
                    {d.riderName}
                    <div className="sub">{d.category.replaceAll('_', ' ')}</div>
                  </td>
                  <td>{d.explanation}</td>
                  <td>
                    {d.hasEvidence ? (
                      <button className="btn-soft" type="button" onClick={() => onPreviewEvidence(d.id, `${d.reference} evidence`)}>
                        View
                      </button>
                    ) : '—'}
                  </td>
                  <td><span className={d.status === 'resolved' ? 'tag on' : 'tag'}>{d.status}</span></td>
                  <td>
                    {(d.status === 'open' || d.status === 'reviewed') && canDecide ? (
                      <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                        {d.status === 'open' ? (
                          <button className="btn-soft" type="button" onClick={() => onReviewDiscrepancy(d, 'reviewed')}>Review</button>
                        ) : null}
                        <button className="btn-soft" type="button" onClick={() => onReviewDiscrepancy(d, 'resolved')}>Resolve</button>
                        <button className="btn-soft" type="button" onClick={() => onReviewDiscrepancy(d, 'rejected')}>Reject</button>
                      </div>
                    ) : (
                      <span className="sub">{d.adminNote || '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search COD by order, customer, rider…"
        />
        <span className="count-pill">{orders.length} COD orders</span>
      </div>
      {orders.length === 0 ? <div className="empty">No COD delivery orders in the current snapshot.</div> : null}
      {orders.length > 0 ? (
        <div className="card table-wrap">
          <table className="table-static">
            <thead>
              <tr>
                <th>Order</th>
                <th>Expected</th>
                <th>Collected</th>
                <th>Status</th>
                <th>Collected at</th>
                <th>Rider</th>
                <th>Customer</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const expected = order.codExpectedAmount ?? order.total
                const collected = order.codCollectedAmount
                const collectedOk = collected != null && Number(collected) > 0
                return (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.id}</strong>
                      <div className="sub">{orderLabel(order.status)}</div>
                    </td>
                    <td>{money(expected)}</td>
                    <td>{collectedOk ? money(collected!) : '—'}</td>
                    <td>
                      <span className={collectedOk ? 'tag on' : 'tag'}>
                        {collectedOk ? 'Collected' : 'Pending collection'}
                      </span>
                    </td>
                    <td>{order.codCollectedAt ? formatWhen(order.codCollectedAt) : '—'}</td>
                    <td>{order.riderName || '—'}</td>
                    <td>{order.customerName}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  )
}

function RiderDetailBody({
  rider,
  orders,
  loading,
  pharmacies,
  approveStoreId,
  setApproveStoreId,
  makePrimary,
  setMakePrimary,
  rejectReason,
  setRejectReason,
  busy,
  onPreview,
  onAskApprove,
  onAskReject,
  onAskToggle,
  analytics,
  analyticsLoading,
  analyticsError,
  reviews,
  offers,
  earnings,
  phase4Loading,
  phase4Error,
  canManagePayouts,
  onModerateReview,
  onApproveEarning,
  onMarkPayable,
  onCreatePayout,
  onApprovePayout,
  onConfirmPayout,
}: {
  rider: AdminRider
  orders: RiderOrderHistoryItem[]
  loading: boolean
  pharmacies: { id: string; name: string }[]
  approveStoreId: string
  setApproveStoreId: (value: string) => void
  makePrimary: boolean
  setMakePrimary: (value: boolean) => void
  rejectReason: string
  setRejectReason: (value: string) => void
  busy: boolean
  onPreview: (title: string, url?: string) => void
  onAskApprove: () => void
  onAskReject: () => void
  onAskToggle: () => void
  analytics: Awaited<ReturnType<typeof getRiderAnalytics>>['analytics'] | null
  analyticsLoading: boolean
  analyticsError: string
  reviews: AdminRiderReviewRow[]
  offers: AdminRiderOfferRow[]
  earnings: AdminRiderEarningsPayload | null
  phase4Loading: boolean
  phase4Error: string
  canManagePayouts: boolean
  onModerateReview: (reviewId: string, status: 'hidden' | 'removed') => void
  onApproveEarning: (entryId: string) => void
  onMarkPayable: (entryId: string) => void
  onCreatePayout: (entries: AdminRiderEarningEntry[]) => void
  onApprovePayout: (payoutId: string) => void
  onConfirmPayout: (payoutId: string) => void
}) {
  const completed = orders.filter((order) => order.status === 'delivered')
  const rejected = orders.filter((order) =>
    order.activities.some((item) => item.label.toLowerCase().includes('reject')),
  )
  const codHistory = orders.filter(
    (order) =>
      (order.paymentLabel || '').toLowerCase().includes('cod') ||
      (order.paymentLabel || '').toLowerCase().includes('cash'),
  )

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="split-2">
        <div>
          <div className="sub">Email</div>
          <div>{rider.email || '—'}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Phone
          </div>
          <div>{rider.phone || '—'}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Vehicle
          </div>
          <div>{rider.vehicle || '—'}</div>
        </div>
        <div>
          <div className="sub">Store</div>
          <div>{rider.storeName || rider.preferredStoreName || '—'}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Approval
          </div>
          <div>{approvalLabel(rider.approvalStatus)}</div>
          <div className="sub" style={{ marginTop: 8 }}>
            Availability
          </div>
          <div>
            {rider.approvalStatus !== 'approved'
              ? '—'
              : rider.active
                ? rider.isDelivering
                  ? 'Delivering'
                  : 'Available'
                : 'Inactive'}
          </div>
        </div>
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Registration documents</h4>
        <div className="btn-row" style={{ flexWrap: 'wrap' }}>
          <button className="btn-soft" type="button" onClick={() => onPreview('National ID', rider.idDocumentUrl)}>
            <FileText size={14} /> ID document
          </button>
          <button
            className="btn-soft"
            type="button"
            onClick={() => onPreview('Driving license', rider.licenseDocumentUrl)}
          >
            <FileText size={14} /> License
          </button>
          <button
            className="btn-soft"
            type="button"
            onClick={() => onPreview('Vehicle document', rider.vehicleDocumentUrl)}
          >
            <FileText size={14} /> Vehicle
          </button>
        </div>
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Current assignment</h4>
        <p className="sub">
          {rider.currentOrderNumber
            ? `${rider.currentOrderNumber} · ${rider.currentOrderStatus}${
                rider.currentOrderAddress ? ` · ${rider.currentOrderAddress}` : ''
              }`
            : 'No open delivery assignment'}
        </p>
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Last GPS</h4>
        {(() => {
          const gps = locationFreshnessLabel(rider.lastLocationAt, rider.lastLat, rider.lastLng)
          return (
            <>
              <span className={gps.tone === 'on' ? 'tag on' : gps.tone === 'warn' ? 'tag' : 'tag off'}>
                {gps.label}
              </span>
              <p className="sub" style={{ marginTop: 6 }}>
                {rider.lastLat != null && rider.lastLng != null
                  ? `${rider.lastLat.toFixed(5)}, ${rider.lastLng.toFixed(5)}`
                  : 'No coordinates recorded'}
                {rider.lastLocationAt ? ` · ${formatWhen(rider.lastLocationAt)}` : ''}
              </p>
            </>
          )
        })()}
      </div>

      {rider.approvalStatus === 'pending' ? (
        <div className="card" style={{ padding: 12 }}>
          <label className="field">
            Assign pharmacy on approval
            <select value={approveStoreId} onChange={(e) => setApproveStoreId(e.target.value)}>
              <option value="">Select store</option>
              {pharmacies.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
          <label
            className="field"
            style={{ marginTop: 8, display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <input type="checkbox" checked={makePrimary} onChange={(e) => setMakePrimary(e.target.checked)} />
            Make primary rider for this store
          </label>
          <label className="field" style={{ marginTop: 8 }}>
            Rejection reason
            <textarea rows={2} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          </label>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn" type="button" disabled={busy} onClick={onAskApprove}>
              <Check size={14} /> Approve
            </button>
            <button className="btn-soft" type="button" disabled={busy} onClick={onAskReject}>
              <X size={14} /> Reject
            </button>
          </div>
        </div>
      ) : null}

      {rider.approvalStatus === 'approved' ? (
        <div className="btn-row">
          <button className="btn-soft" type="button" disabled={busy} onClick={onAskToggle}>
            {rider.active ? 'Set inactive' : 'Set active'}
          </button>
        </div>
      ) : null}

      {rider.approvalStatus === 'rejected' ? (
        <p className="sub">Rejected reason: {rider.rejectedReason || '—'}</p>
      ) : null}

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Performance analytics</h4>
        {analyticsLoading ? <p className="sub">Loading analytics…</p> : null}
        {analyticsError ? <p className="sub" style={{ color: '#dc2626' }}>{analyticsError}</p> : null}
        {analytics ? (
          <div className="overview-analytics-grid">
            <div className="card"><strong>{analytics.completedDeliveries}</strong><p className="sub">Completed deliveries</p></div>
            <div className="card"><strong>{analytics.averageDeliveryTimeMinutes == null ? 'N/A' : `${analytics.averageDeliveryTimeMinutes} min`}</strong><p className="sub">Average delivery time</p></div>
            <div className="card"><strong>{analytics.failedDeliveryRate == null ? 'N/A' : `${analytics.failedDeliveryRate.toFixed(1)}%`}</strong><p className="sub">Failed delivery rate</p></div>
            <div className="card"><strong>{analytics.customerRating == null ? 'N/A' : `${analytics.customerRating.toFixed(1)} / 5 (${analytics.customerRatingCount})`}</strong><p className="sub">Customer rating</p></div>
            <div className="card"><strong>{analytics.acceptanceRate == null ? 'N/A' : `${analytics.acceptanceRate.toFixed(1)}%`}</strong><p className="sub">Acceptance rate</p></div>
            <div className="card"><strong>{money(analytics.monthlyEarnings.amount)}</strong><p className="sub">Associated fees (not verified rider payout)</p></div>
            {analytics.monthlyEarnings.netEarnings != null ? <div className="card"><strong>{money(analytics.monthlyEarnings.netEarnings)}</strong><p className="sub">Ledger earnings</p></div> : null}
            {analytics.monthlyEarnings.pendingPayout != null ? <div className="card"><strong>{money(analytics.monthlyEarnings.pendingPayout)}</strong><p className="sub">Pending payout</p></div> : null}
            {analytics.monthlyEarnings.paidAmount != null ? <div className="card"><strong>{money(analytics.monthlyEarnings.paidAmount)}</strong><p className="sub">Paid</p></div> : null}
          </div>
        ) : null}
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Delivery history</h4>
        {loading ? <p className="sub">Loading history…</p> : null}
        {!loading && orders.length === 0 ? <p className="sub">No assigned orders yet.</p> : null}
        {!loading && orders.length > 0 ? (
          <div className="table-wrap">
            <table className="table-static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Status</th>
                  <th>Customer</th>
                  <th>Total</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, 20).map((order) => (
                  <tr key={order.number}>
                    <td>{order.number}</td>
                    <td>{orderLabel(order.status)}</td>
                    <td>{order.customerName}</td>
                    <td>{money(order.total)}</td>
                    <td>{formatWhen(order.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <p className="sub" style={{ marginTop: 8 }}>
          Completed {completed.length} · Rejected assignment signals {rejected.length} · COD-linked {codHistory.length}
        </p>
      </div>

      {codHistory.some((order) => order.codCollectedAmount != null) ? (
        <div>
          <h4 style={{ margin: '0 0 8px' }}>COD collections</h4>
          <div className="table-wrap">
            <table className="table-static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Expected</th>
                  <th>Collected</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {codHistory.map((order) => (
                  <tr key={`cod-${order.number}`}>
                    <td>{order.number}</td>
                    <td>{order.codExpectedAmount != null ? money(order.codExpectedAmount) : '—'}</td>
                    <td>{order.codCollectedAmount != null ? money(order.codCollectedAmount) : '—'}</td>
                    <td>{order.codCollectedAt ? formatWhen(order.codCollectedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Customer reviews & moderation</h4>
        {phase4Loading ? <p className="sub">Loading reviews…</p> : null}
        {phase4Error ? <p className="sub" style={{ color: '#dc2626' }}>{phase4Error}</p> : null}
        {!phase4Loading && reviews.length === 0 ? (
          <p className="sub">No customer reviews for this rider yet.</p>
        ) : null}
        {!phase4Loading && reviews.length > 0 ? (
          <div className="table-wrap">
            <table className="table-static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Rating</th>
                  <th>Comment</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {reviews.map((rev) => (
                  <tr key={rev.id}>
                    <td>{rev.orderNumber}</td>
                    <td>{rev.customerName}</td>
                    <td>{rev.rating} / 5</td>
                    <td>
                      {rev.comment || '—'}
                      {rev.moderationNote ? <div className="sub">Note: {rev.moderationNote}</div> : null}
                    </td>
                    <td><span className={`tag ${rev.status === 'published' ? 'on' : ''}`}>{rev.status}</span></td>
                    <td>
                      {rev.status === 'published' && canManagePayouts ? (
                        <div className="btn-row">
                          <button className="btn-soft" type="button" onClick={() => onModerateReview(rev.id, 'hidden')}>Hide</button>
                          <button className="btn-soft" type="button" onClick={() => onModerateReview(rev.id, 'removed')}>Remove</button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div>
        <h4 style={{ margin: '0 0 8px' }}>Assignment offer history</h4>
        {!phase4Loading && offers.length === 0 ? (
          <p className="sub">No assignment offers recorded for this rider.</p>
        ) : null}
        {!phase4Loading && offers.length > 0 ? (
          <div className="table-wrap">
            <table className="table-static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Offer status</th>
                  <th>Order status</th>
                  <th>Expires</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {offers.slice(0, 20).map((offer) => (
                  <tr key={offer.id}>
                    <td>{offer.orderNumber}</td>
                    <td><span className="tag">{offer.status}</span></td>
                    <td>{orderLabel(offer.orderStatus)}</td>
                    <td>{formatWhen(offer.expiresAt)}</td>
                    <td>{formatWhen(offer.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div>
        <div className="block-head" style={{ marginBottom: 8 }}>
          <h4 style={{ margin: 0 }}>Earnings ledger & payouts</h4>
          {canManagePayouts && earnings && earnings.entries.some((e) => e.status === 'payable' && !e.payoutId) ? (
            <button
              className="btn-primary"
              type="button"
              onClick={() =>
                onCreatePayout(earnings.entries.filter((e) => e.status === 'payable' && !e.payoutId))
              }
            >
              Create payout for payable entries
            </button>
          ) : null}
        </div>
        {earnings ? (
          <>
            <div className="overview-analytics-grid" style={{ marginBottom: 10 }}>
              <div className="card"><strong>{money(earnings.balance.pending)}</strong><p className="sub">Pending</p></div>
              <div className="card"><strong>{money(earnings.balance.approved)}</strong><p className="sub">Approved</p></div>
              <div className="card"><strong>{money(earnings.balance.payable)}</strong><p className="sub">Payable</p></div>
              <div className="card"><strong>{money(earnings.balance.paid)}</strong><p className="sub">Paid</p></div>
            </div>
            {earnings.entries.length === 0 ? (
              <p className="sub">No earning ledger entries yet.</p>
            ) : (
              <div className="table-wrap" style={{ marginBottom: 12 }}>
                <table className="table-static">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>When</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {earnings.entries.map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          {entry.source}
                          {entry.note ? <div className="sub">{entry.note}</div> : null}
                        </td>
                        <td>{money(entry.netAmount)}</td>
                        <td><span className="tag">{entry.status}</span></td>
                        <td>{formatWhen(entry.createdAt)}</td>
                        <td>
                          {canManagePayouts ? (
                            <div className="btn-row">
                              {entry.status === 'pending' ? (
                                <button className="btn-soft" type="button" onClick={() => onApproveEarning(entry.id)}>Approve</button>
                              ) : null}
                              {entry.status === 'approved' && !entry.payoutId ? (
                                <button className="btn-soft" type="button" onClick={() => onMarkPayable(entry.id)}>Mark payable</button>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <h5 style={{ margin: '10px 0 6px' }}>Payouts</h5>
            {earnings.payouts.length === 0 ? (
              <p className="sub">No payouts created yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table-static">
                  <thead>
                    <tr>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Method / Ref</th>
                      <th>Created</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {earnings.payouts.map((payout) => (
                      <tr key={payout.id}>
                        <td>{money(payout.amount)}</td>
                        <td><span className={`tag ${payout.status === 'paid' ? 'on' : ''}`}>{payout.status}</span></td>
                        <td>{payout.method || '—'} {payout.reference ? `· ${payout.reference}` : ''}</td>
                        <td>{formatWhen(payout.createdAt)}</td>
                        <td>
                          {canManagePayouts ? (
                            <div className="btn-row">
                              {payout.status === 'pending' ? (
                                <button className="btn-soft" type="button" onClick={() => onApprovePayout(payout.id)}>Approve</button>
                              ) : null}
                              {payout.status === 'approved' ? (
                                <button className="btn-soft" type="button" onClick={() => onConfirmPayout(payout.id)}>Confirm paid</button>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  )
}
