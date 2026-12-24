import assert from 'node:assert/strict'
import test from 'node:test'
import { boardColumnForOrder, isCodOrder, isDeliveryOrder } from './deliveryOps'
import type { AdminOrder } from '../types'

const order = (status: AdminOrder['status'], riderId = 'r1') => ({
  status, riderId, deliveryType: 'standard', paymentLabel: 'COD',
}) as AdminOrder

test('delivery board distinguishes assigned, in-transit and completed orders', () => {
  assert.equal(boardColumnForOrder(order('placed', '')), 'awaiting')
  assert.equal(boardColumnForOrder(order('placed')), 'assigned')
  assert.equal(boardColumnForOrder(order('out_for_delivery')), 'in_transit')
  assert.equal(boardColumnForOrder(order('delivered')), 'delivered')
  assert.equal(isCodOrder(order('placed')), true)
  assert.equal(isDeliveryOrder({ ...order('placed'), deliveryType: 'pickup' }), false)
})
