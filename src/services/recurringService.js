import { todayISO } from '../utils/helpers'
import { expenseService } from './expenseService'
import { moneyService } from './moneyService'

const STORAGE_PREFIX = 'fintrack-recurring-rules'
const MAX_CATCHUP_OCCURRENCES = 12
const syncingUsers = new Set()

function storageKey(userId) {
  return `${STORAGE_PREFIX}:${userId}`
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

export function formatISODate(year, monthIndex, day) {
  const maxDay = new Date(year, monthIndex + 1, 0).getDate()
  const safeDay = Math.min(Math.max(1, day), maxDay)
  return `${year}-${pad2(monthIndex + 1)}-${pad2(safeDay)}`
}

function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function addDaysISO(iso, days) {
  const dt = parseISODate(iso)
  dt.setDate(dt.getDate() + days)
  return formatISODate(dt.getFullYear(), dt.getMonth(), dt.getDate())
}

function nextScheduledDate(rule, afterDateISO) {
  const base = parseISODate(afterDateISO)
  if (rule.frequency === 'daily') {
    return addDaysISO(afterDateISO, 1)
  }
  if (rule.frequency === 'weekly') {
    const targetDow = Number.isInteger(rule.dayOfWeek) ? rule.dayOfWeek : base.getDay()
    const currentDow = base.getDay()
    const delta = ((targetDow - currentDow + 7) % 7) || 7
    return addDaysISO(afterDateISO, delta)
  }
  // Monthly (default): clamp dayOfMonth to target month length
  const day = Math.min(Math.max(1, Number(rule.dayOfMonth) || base.getDate()), 31)
  const nextMonth = new Date(base.getFullYear(), base.getMonth() + 1, 1)
  return formatISODate(nextMonth.getFullYear(), nextMonth.getMonth(), day)
}

/**
 * Compute all due ISO dates up to `upToDate` (inclusive) that haven't been generated yet.
 */
export function getDueDatesForRule(rule, upToDate = todayISO()) {
  if (!rule || !rule.active) return []
  const startDate = rule.startDate || upToDate
  if (startDate > upToDate) return []

  const dates = []
  let cursor = null

  if (!rule.lastGeneratedDate) {
    // First run: check whether startDate itself matches the schedule or step to next match
    const startDt = parseISODate(startDate)
    if (rule.frequency === 'daily') {
      cursor = startDate
    } else if (rule.frequency === 'weekly') {
      const targetDow = Number.isInteger(rule.dayOfWeek) ? rule.dayOfWeek : startDt.getDay()
      const delta = (targetDow - startDt.getDay() + 7) % 7
      cursor = addDaysISO(startDate, delta)
    } else {
      const targetDay = Math.min(Math.max(1, Number(rule.dayOfMonth) || startDt.getDate()), 31)
      const thisMonthCandidate = formatISODate(startDt.getFullYear(), startDt.getMonth(), targetDay)
      if (thisMonthCandidate >= startDate) {
        cursor = thisMonthCandidate
      } else {
        const nextM = new Date(startDt.getFullYear(), startDt.getMonth() + 1, 1)
        cursor = formatISODate(nextM.getFullYear(), nextM.getMonth(), targetDay)
      }
    }
  } else {
    cursor = nextScheduledDate(rule, rule.lastGeneratedDate)
  }

  while (cursor && cursor <= upToDate && dates.length < MAX_CATCHUP_OCCURRENCES) {
    dates.push(cursor)
    cursor = nextScheduledDate(rule, cursor)
  }

  return dates
}

export function getNextDueDisplayDate(rule, today = todayISO()) {
  if (!rule || !rule.active) return null
  if (!rule.lastGeneratedDate) {
    const dueNow = getDueDatesForRule(rule, today)
    if (dueNow.length > 0) return dueNow[0]
    const future = getDueDatesForRule(rule, addDaysISO(today, 40))
    return future[0] || rule.startDate
  }
  return nextScheduledDate(rule, rule.lastGeneratedDate)
}

export function readRecurringRules(userId) {
  if (!userId) return []
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function writeRecurringRules(userId, rules) {
  if (!userId) return
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(rules))
  } catch {}
}

export function getRulesByKind(userId, kind) {
  return readRecurringRules(userId).filter(r => !kind || r.kind === kind)
}

export function createRecurringRule(userId, ruleInput, logTodayIfDue = true) {
  const today = todayISO()
  const amount = parseFloat(ruleInput.amount)
  if (!userId || !amount || amount <= 0) {
    throw new Error('Valid amount is required')
  }

  const rule = {
    id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: ruleInput.kind === 'money' ? 'money' : 'expense',
    amount,
    categoryOrSource: ruleInput.categoryOrSource || (ruleInput.kind === 'money' ? 'Parents' : 'Other'),
    note: (ruleInput.note || '').trim(),
    frequency: ['daily', 'weekly', 'monthly'].includes(ruleInput.frequency) ? ruleInput.frequency : 'monthly',
    dayOfMonth: Number(ruleInput.dayOfMonth) || new Date().getDate(),
    dayOfWeek: Number.isInteger(ruleInput.dayOfWeek) ? ruleInput.dayOfWeek : new Date().getDay(),
    startDate: ruleInput.startDate || today,
    lastGeneratedDate: logTodayIfDue ? null : today,
    active: true,
    createdAt: new Date().toISOString(),
  }

  const rules = readRecurringRules(userId)
  rules.unshift(rule)
  writeRecurringRules(userId, rules)
  return rule
}

export function toggleRecurringRule(userId, ruleId) {
  const rules = readRecurringRules(userId).map(r =>
    r.id === ruleId ? { ...r, active: !r.active } : r
  )
  writeRecurringRules(userId, rules)
  return rules
}

export function deleteRecurringRule(userId, ruleId) {
  const rules = readRecurringRules(userId).filter(r => r.id !== ruleId)
  writeRecurringRules(userId, rules)
  return rules
}

/**
 * Materialize any due recurring rules into expenses / money_received (with offline fallback).
 * Updates lastGeneratedDate synchronously before async inserts to avoid duplicate runs.
 */
export async function syncDueRecurringRules(userId, upToDate = todayISO()) {
  if (!userId || syncingUsers.has(userId)) {
    return { generatedExpenses: 0, generatedIncome: 0, totalGenerated: 0 }
  }

  syncingUsers.add(userId)
  try {
    const rules = readRecurringRules(userId)
    if (rules.length === 0) {
      return { generatedExpenses: 0, generatedIncome: 0, totalGenerated: 0 }
    }

    const expenseRows = []
    const moneyRows = []
    let changed = false

    const updatedRules = rules.map(rule => {
      const dueDates = getDueDatesForRule(rule, upToDate)
      if (dueDates.length === 0) return rule
      changed = true

      for (const dt of dueDates) {
        const autoNote = rule.note
          ? `${rule.note} (Recurring)`
          : `${rule.categoryOrSource} (Recurring)`
        if (rule.kind === 'money') {
          moneyRows.push({
            user_id: userId,
            amount: rule.amount,
            source: rule.categoryOrSource,
            date: dt,
            note: autoNote,
          })
        } else {
          expenseRows.push({
            user_id: userId,
            amount: rule.amount,
            category: rule.categoryOrSource,
            date: dt,
            note: autoNote,
          })
        }
      }

      return { ...rule, lastGeneratedDate: dueDates[dueDates.length - 1] }
    })

    if (!changed) {
      return { generatedExpenses: 0, generatedIncome: 0, totalGenerated: 0 }
    }

    // Persist cursor synchronously first so concurrent tabs/effects don't double-enqueue
    writeRecurringRules(userId, updatedRules)

    const tasks = []
    if (expenseRows.length > 0) tasks.push(expenseService.addBatchWithOffline(userId, expenseRows))
    if (moneyRows.length > 0) tasks.push(moneyService.addBatchWithOffline(userId, moneyRows))
    await Promise.all(tasks)

    window.dispatchEvent(new CustomEvent('jarvis-data-updated'))
    return {
      generatedExpenses: expenseRows.length,
      generatedIncome: moneyRows.length,
      totalGenerated: expenseRows.length + moneyRows.length,
    }
  } finally {
    syncingUsers.delete(userId)
  }
}
