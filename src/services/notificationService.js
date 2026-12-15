import { supabase } from '../lib/supabase'
import { expenseService } from './expenseService'
import { moneyService } from './moneyService'
import { calcGoalProgress, formatCurrency, todayISO } from '../utils/helpers'

const LAST_EXPORT_KEY = 'jarvis-last-export'

/** Compute days difference (target YYYY-MM-DD minus today local midnight). */
function daysUntil(dateStr) {
  if (!dateStr) return null
  const now = new Date()
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const [y, m, d] = dateStr.split('-').map(Number)
  const target = new Date(y, m - 1, d)
  return Math.round((target - todayLocal) / (1000 * 60 * 60 * 24))
}

export function recordBackupTimestamp() {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString())
  } catch {}
}

/** Generate smart in-app notifications from the user's current financial & goal data. */
export async function fetchSmartNotifications(userId) {
  if (!userId) return []

  const [moneySummary, expenseSummary, goalsRes] = await Promise.all([
    moneyService.getSummary(userId),
    expenseService.getSummary(userId),
    supabase
      .from('goals')
      .select('id, title, target_amount, current_amount, progress_percentage, deadline')
      .eq('user_id', userId)
      .eq('status', 'Active'),
  ])

  if (goalsRes.error) throw goalsRes.error

  const alerts = []
  const now = new Date()
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const today = todayISO()

  const { total: totalReceived, monthly: monthlyReceived } = moneySummary
  const { total: totalExpenses, monthly: monthlyExpenses, today: todayExpenses, categoryTotals } = expenseSummary
  const balance = totalReceived - totalExpenses

  // 1. Monthly spending vs monthly received
  if (monthlyReceived > 0 && monthlyExpenses > 0) {
    const pct = Math.round((monthlyExpenses / monthlyReceived) * 100)
    if (monthlyExpenses >= monthlyReceived) {
      alerts.push({
        id: `spend-over-${currentYM}`,
        severity: 'danger',
        category: 'budget',
        title: 'Monthly spending exceeded income',
        message: `Spent ${formatCurrency(monthlyExpenses)} vs ${formatCurrency(monthlyReceived)} received (${pct}%).`,
        route: '/reports',
      })
    } else if (pct >= 80) {
      alerts.push({
        id: `spend-high-${currentYM}`,
        severity: 'warning',
        category: 'budget',
        title: `${pct}% of monthly income spent`,
        message: `${formatCurrency(monthlyExpenses)} spent out of ${formatCurrency(monthlyReceived)} received this month.`,
        route: '/reports',
      })
    }
  }

  // 2. Overall balance check
  if (totalReceived > 0) {
    if (balance <= 0) {
      alerts.push({
        id: `balance-empty-${currentYM}`,
        severity: 'danger',
        category: 'balance',
        title: balance < 0 ? 'Balance is negative' : 'Balance reached ₹0',
        message: `Overall balance is ${formatCurrency(balance)}. Review expenses or log received funds.`,
        route: '/money',
      })
    } else if (balance < 500) {
      alerts.push({
        id: `balance-low-${currentYM}`,
        severity: 'warning',
        category: 'balance',
        title: 'Low balance alert',
        message: `Only ${formatCurrency(balance)} remaining overall.`,
        route: '/money',
      })
    }
  }

  // 3. Active goal deadline alerts
  for (const goal of goalsRes.data || []) {
    const days = daysUntil(goal.deadline)
    if (days === null) continue
    const pct = goal.target_amount
      ? calcGoalProgress(goal.current_amount || 0, goal.target_amount)
      : (goal.progress_percentage || 0)

    if (days < 0) {
      const ago = Math.abs(days)
      alerts.push({
        id: `goal-overdue-${goal.id}`,
        severity: 'danger',
        category: 'goal',
        title: `Goal overdue: ${goal.title}`,
        message: `Deadline passed ${ago} day${ago === 1 ? '' : 's'} ago (${pct}% done).`,
        route: '/goals',
      })
    } else if (days === 0) {
      alerts.push({
        id: `goal-today-${goal.id}-${today}`,
        severity: 'warning',
        category: 'goal',
        title: `Goal due today: ${goal.title}`,
        message: `Currently at ${pct}% progress.`,
        route: '/goals',
      })
    } else if (days <= 7) {
      alerts.push({
        id: `goal-soon-${goal.id}-${days <= 2 ? 'urgent' : 'week'}`,
        severity: 'warning',
        category: 'goal',
        title: `Goal due in ${days} day${days === 1 ? '' : 's'}: ${goal.title}`,
        message: `Currently at ${pct}% progress.`,
        route: '/goals',
      })
    }
  }

  // 4. Daily expense check-in
  if (todayExpenses === 0) {
    alerts.push({
      id: `daily-checkin-${today}`,
      severity: 'info',
      category: 'checkin',
      title: 'No expenses logged today',
      message: 'Tap here to review Expenses or use Quick Add (+) to log today.',
      route: '/expenses',
    })
  }

  // 5. Top spending category insight (>= 40% of monthly spend)
  if (monthlyExpenses > 0) {
    const entries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])
    if (entries.length > 0) {
      const [topCat, topAmt] = entries[0]
      const pct = Math.round((topAmt / monthlyExpenses) * 100)
      if (pct >= 40) {
        alerts.push({
          id: `top-cat-${currentYM}-${topCat}`,
          severity: 'info',
          category: 'insight',
          title: `Top spend: ${topCat} (${pct}%)`,
          message: `${formatCurrency(topAmt)} spent on ${topCat} this month.`,
          route: '/reports',
        })
      }
    }
  }

  // 6. Backup reminder (if user has data and hasn't exported in 30+ days)
  if (totalReceived > 0 || totalExpenses > 0) {
    let needsBackup = false
    try {
      const lastExport = localStorage.getItem(LAST_EXPORT_KEY)
      if (!lastExport) {
        needsBackup = true
      } else {
        const daysSince = (Date.now() - new Date(lastExport).getTime()) / (1000 * 60 * 60 * 24)
        if (daysSince >= 30) needsBackup = true
      }
    } catch {}

    if (needsBackup) {
      alerts.push({
        id: `backup-reminder-${currentYM}`,
        severity: 'info',
        category: 'backup',
        title: 'Backup your data',
        message: 'Export a JSON backup of your records from Settings.',
        route: '/settings',
      })
    }
  }

  return alerts
}
