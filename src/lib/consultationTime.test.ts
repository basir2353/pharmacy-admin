import assert from 'node:assert/strict'
import test from 'node:test'
import { consultationLocalToIso, formatConsultationTime } from './consultationTime'

test('converts Karachi wall time without using the browser timezone', () => {
  assert.equal(consultationLocalToIso('2026-01-01T14:00', 'Asia/Karachi'), '2026-01-01T09:00:00.000Z')
  assert.match(formatConsultationTime('2026-01-01T09:00:00Z', 'Asia/Karachi'), /14:00.*Asia\/Karachi/)
})

test('rejects invalid, nonexistent and ambiguous local times', () => {
  assert.equal(consultationLocalToIso('2026-02-30T14:00', 'Asia/Karachi'), null)
  assert.equal(consultationLocalToIso('2026-03-08T02:30', 'America/New_York'), null)
  assert.equal(consultationLocalToIso('2026-11-01T01:30', 'America/New_York'), null)
  assert.equal(consultationLocalToIso('2026-01-01T14:00', 'bad/zone'), null)
})
