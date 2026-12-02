import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeRole, isCanonicalRole, roleWorkspace } from '../lib/auth/roles.ts'
import {
  canAccessWorkspace,
  canApproveReservations,
  canVerifyPayments,
  canRecordPayments,
  canManageInventory,
  canAssignRoles,
  canAccessOwnResource,
} from '../lib/auth/permissions.ts'

test('legacy admin resolves to administrator', () => {
  assert.equal(normalizeRole('admin'), 'administrator')
})

test('legacy customer resolves to client', () => {
  assert.equal(normalizeRole('customer'), 'client')
})

test('new canonical roles are recognized', () => {
  for (const role of ['administrator', 'manager', 'inventory', 'client']) {
    assert.equal(isCanonicalRole(role), true)
  }
})

test('unknown roles are not trusted', () => {
  assert.equal(normalizeRole('superuser'), null)
  assert.equal(normalizeRole(''), null)
  assert.equal(normalizeRole(null), null)
})

test('each canonical role maps to its workspace', () => {
  assert.equal(roleWorkspace(normalizeRole('admin')), '/administrator')
  assert.equal(roleWorkspace(normalizeRole('customer')), '/client')
  assert.equal(roleWorkspace(normalizeRole('manager')), '/manager')
  assert.equal(roleWorkspace(normalizeRole('inventory')), '/inventory')
})

test('canonical role set excludes legacy values', () => {
  assert.equal(isCanonicalRole('admin'), false)
  assert.equal(isCanonicalRole('customer'), false)
})

test('only each matching role may access its workspace', () => {
  assert.equal(canAccessWorkspace('administrator', 'administrator'), true)
  assert.equal(canAccessWorkspace('administrator', 'manager'), false)
  assert.equal(canAccessWorkspace('manager', 'manager'), true)
  assert.equal(canAccessWorkspace('inventory', 'inventory'), true)
  assert.equal(canAccessWorkspace('client', 'client'), true)
})

test('reservation and payment operations remain Manager-only', () => {
  for (const role of ['administrator', 'inventory', 'client']) {
    assert.equal(canApproveReservations(role), false)
    assert.equal(canVerifyPayments(role), false)
    assert.equal(canRecordPayments(role), false)
  }
  assert.equal(canApproveReservations('manager'), true)
  assert.equal(canVerifyPayments('manager'), true)
  assert.equal(canRecordPayments('manager'), true)
})

test('inventory only has inventory operations', () => {
  assert.equal(canManageInventory('inventory'), true)
  assert.equal(canManageInventory('manager'), false)
  assert.equal(canManageInventory('administrator'), false)
})

test('only Administrator can assign roles', () => {
  assert.equal(canAssignRoles('administrator'), true)
  assert.equal(canAssignRoles('manager'), false)
  assert.equal(canAssignRoles('inventory'), false)
  assert.equal(canAssignRoles('client'), false)
})

test('Client ownership prevents cross-client access', () => {
  assert.equal(canAccessOwnResource('client', 'client-a', 'client-a'), true)
  assert.equal(canAccessOwnResource('client', 'client-a', 'client-b'), false)
  assert.equal(canAccessOwnResource('manager', 'client-a', 'client-a'), false)
})

test('Administrator has no Manager operational permissions', () => {
  assert.equal(canApproveReservations('administrator'), false)
  assert.equal(canVerifyPayments('administrator'), false)
  assert.equal(canRecordPayments('administrator'), false)
  assert.equal(canManageInventory('administrator'), false)
})

test('Manager alone receives operational Manager permissions', () => {
  assert.equal(canApproveReservations('manager'), true)
  assert.equal(canVerifyPayments('manager'), true)
  assert.equal(canRecordPayments('manager'), true)

  for (const role of ['administrator', 'inventory', 'client']) {
    assert.equal(canApproveReservations(role), false)
    assert.equal(canVerifyPayments(role), false)
    assert.equal(canRecordPayments(role), false)
  }
})
