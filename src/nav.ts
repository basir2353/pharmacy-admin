import type { PageId } from './types'

export const TOP_NAV: { id: PageId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'operations', label: 'Operations' },
  { id: 'orders', label: 'Orders' },
  { id: 'payments', label: 'Payments' },
  { id: 'medicines', label: 'Medicines' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'purchasing', label: 'Purchasing' },
  { id: 'prescriptions', label: 'Photo Requests' },
  { id: 'pharmacies', label: 'Stores' },
  { id: 'riders', label: 'Rider' },
  { id: 'customers', label: 'Customers' },
  { id: 'reports', label: 'Reports' },
]

/** Shown in header + sidebar while a single store workspace is open. */
export const STORE_TOP_NAV: { id: PageId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'orders', label: 'Orders' },
  { id: 'medicines', label: 'Products' },
  { id: 'prescriptions', label: 'Photo Requests' },
  { id: 'pharmacies', label: 'Delivery' },
  { id: 'riders', label: 'Rider' },
  { id: 'settings', label: 'Store' },
]

export const PAGE_IDS: PageId[] = [
  'equivalents',
  'overview',
  'operations',
  'payouts',
  'loyalty',
  'orders',
  'payments',
  'medicines',
  'scanner',
  'reviews',
  'purchasing',
  'prescriptions',
  'customers',
  'family',
  'cabinet',
  'med-subs',
  'erp-subs',
  'pharmacies',
  'riders',
  'rider-duty',
  'team',
  'parallel',
  'reminders',
  'mobile',
  'reports',
  'analytics',
  'audit',
  'messages',
  'settings',
  'pos',
  'companies',
  'expiry-reports',
  'controlled',
  'printing',
  'sales-returns',
  'rack-shelf-bin',
  'shifts',
  'khata',
  'accounting-hub',
  'chart-of-accounts',
  'cash',
  'bank',
  'receivables',
  'payables',
  'expenses',
  'journal-vouchers',
  'pl-tb-bs',
  'doctor-crm',
  'tax-reports',
  'loyalty',
]

export function pageFromHash(hash = window.location.hash): PageId {
  const id = hash.replace('#', '').split('?')[0] as PageId
  return PAGE_IDS.includes(id) ? id : 'overview'
}

export function hashQuery(key: string) {
  const query = window.location.hash.split('?')[1] ?? ''
  return new URLSearchParams(query).get(key) ?? ''
}

export function workspaceFromHash() {
  return hashQuery('workspace')
}

export function buildHash(page: PageId, search = '', workspaceId = '') {
  const params = new URLSearchParams(search)
  if (workspaceId) params.set('workspace', workspaceId)
  else params.delete('workspace')
  const query = params.toString()
  return `#${page}${query ? `?${query}` : ''}`
}
