import { supabase } from '../lib/supabase'

const QUEUE_PREFIX = 'fintrack-offline-queue'
let flushing = false

function queueKey(userId) {
  return userId ? `${QUEUE_PREFIX}:${userId}` : QUEUE_PREFIX
}

export function isNetworkError(err) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  const msg = (err?.message || '').toLowerCase()
  return (
    err?.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('load failed') ||
    msg.includes('fetch')
  )
}

export function getQueue(userId) {
  if (!userId) return []
  try {
    const raw = localStorage.getItem(queueKey(userId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeQueue(userId, items) {
  if (!userId) return
  try {
    localStorage.setItem(queueKey(userId), JSON.stringify(items))
  } catch {}
}

export function getQueuedRecords(userId, table) {
  return getQueue(userId)
    .filter(item => item.table === table)
    .map(item => ({
      ...item.payload,
      id: item.localId,
      _pending: true,
      _queuedAt: item.createdAt,
    }))
}

export function getPendingCount(userId) {
  return getQueue(userId).length
}

export function enqueueRecords(userId, table, records) {
  const current = getQueue(userId)
  const list = Array.isArray(records) ? records : [records]
  const now = new Date().toISOString()
  const additions = list.map((payload, idx) => ({
    localId: `offline-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    table,
    payload,
    createdAt: now,
  }))
  const next = [...additions, ...current]
  writeQueue(userId, next)
  window.dispatchEvent(new Event('jarvis-data-updated'))
  return additions.map(a => ({ ...a.payload, id: a.localId, _pending: true }))
}

export function removeQueuedRecord(userId, localId) {
  const next = getQueue(userId).filter(item => item.localId !== localId)
  writeQueue(userId, next)
  window.dispatchEvent(new Event('jarvis-data-updated'))
}

/** Flush queued offline inserts to Supabase in one batch per table. */
export async function flushOfflineQueue(userId) {
  if (!userId || flushing) return { syncedCount: 0, remainingCount: getPendingCount(userId) }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { syncedCount: 0, remainingCount: getPendingCount(userId) }
  }

  const queue = getQueue(userId)
  if (queue.length === 0) return { syncedCount: 0, remainingCount: 0 }

  flushing = true
  let syncedCount = 0
  const failedIds = new Set()

  try {
    for (const table of ['money_received', 'expenses']) {
      const items = queue.filter(q => q.table === table)
      if (items.length === 0) continue

      const payloads = items.map(i => i.payload)
      const { error } = await supabase.from(table).insert(payloads)
      if (error) {
        items.forEach(i => failedIds.add(i.localId))
      } else {
        syncedCount += items.length
      }
    }

    const remaining = queue.filter(q => failedIds.has(q.localId))
    writeQueue(userId, remaining)

    if (syncedCount > 0) {
      window.dispatchEvent(new Event('jarvis-data-updated'))
    }
    return { syncedCount, remainingCount: remaining.length }
  } finally {
    flushing = false
  }
}
