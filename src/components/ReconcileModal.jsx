import { useState, useEffect } from 'react'
import { Scale, CheckCircle2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  EXPENSE_CATEGORIES,
  MONEY_SOURCES,
  formatCurrency,
  getCurrencySymbol,
  todayISO,
} from '../utils/helpers'
import { expenseService } from '../services/expenseService'
import { moneyService } from '../services/moneyService'

export default function ReconcileModal({ userId, onClose, onReconciled }) {
  const [loadingTotals, setLoadingTotals] = useState(true)
  const [tracked, setTracked] = useState({ income: 0, expenses: 0, balance: 0 })
  const [actualInput, setActualInput] = useState('')
  const [category, setCategory] = useState('Other')
  const [source, setSource] = useState('Other')
  const [note, setNote] = useState('Balance reconcile adjustment')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    async function loadSummaries() {
      if (!userId) return
      setLoadingTotals(true)
      try {
        const [mon, exp] = await Promise.all([
          moneyService.getSummary(userId),
          expenseService.getSummary(userId),
        ])
        if (!active) return
        setTracked({
          income: mon.total,
          expenses: exp.total,
          balance: Math.round((mon.total - exp.total) * 100) / 100,
        })
      } catch {
        if (active) toast.error('Could not load tracked balance')
      } finally {
        if (active) setLoadingTotals(false)
      }
    }
    loadSummaries()
    return () => { active = false }
  }, [userId])

  const parsedActual = actualInput === '' ? null : parseFloat(actualInput)
  const hasValidActual = parsedActual !== null && !Number.isNaN(parsedActual)
  const diff = hasValidActual ? Math.round((parsedActual - tracked.balance) * 100) / 100 : 0
  const absDiff = Math.abs(diff)
  const needsExpense = hasValidActual && diff < -0.009
  const needsIncome = hasValidActual && diff > 0.009
  const isMatched = hasValidActual && absDiff <= 0.009

  async function handleApplyAdjustment(e) {
    e.preventDefault()
    if (!hasValidActual || isMatched) return

    setSaving(true)
    try {
      const cleanNote = note.trim() || 'Balance reconcile adjustment'
      if (needsExpense) {
        const res = await expenseService.addWithOffline(userId, {
          user_id: userId,
          amount: absDiff,
          category,
          date: todayISO(),
          note: cleanNote,
        })
        toast.success(
          res.offline
            ? `Saved ${formatCurrency(absDiff)} expense adjustment offline!`
            : `Logged ${formatCurrency(absDiff)} expense adjustment!`
        )
      } else if (needsIncome) {
        const res = await moneyService.addWithOffline(userId, {
          user_id: userId,
          amount: absDiff,
          source,
          date: todayISO(),
          note: cleanNote,
        })
        toast.success(
          res.offline
            ? `Saved ${formatCurrency(absDiff)} income adjustment offline!`
            : `Logged ${formatCurrency(absDiff)} income adjustment!`
        )
      }
      window.dispatchEvent(new CustomEvent('jarvis-data-updated'))
      onReconciled?.()
    } catch (err) {
      toast.error(err.message || 'Failed to apply adjustment')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Scale size={17} color="var(--accent-red)" />
            <span>10-Second Balance Reconcile</span>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <form onSubmit={handleApplyAdjustment}>
          <div className="modal-body">
            <p className="feature-helper-text">
              Missed logging small cash or UPI spends? Enter your real bank/wallet balance below to catch up in one tap.
            </p>

            {loadingTotals ? (
              <div className="loading-spinner" style={{ padding: 20 }}><div className="spinner" /></div>
            ) : (
              <>
                <div className="reconcile-stats">
                  <div>
                    <div className="reconcile-stat-label">Tracked Income</div>
                    <div className="reconcile-stat-val" style={{ color: 'var(--success)' }}>{formatCurrency(tracked.income)}</div>
                  </div>
                  <div>
                    <div className="reconcile-stat-label">Tracked Spent</div>
                    <div className="reconcile-stat-val" style={{ color: 'var(--error)' }}>{formatCurrency(tracked.expenses)}</div>
                  </div>
                  <div>
                    <div className="reconcile-stat-label">Tracked Balance</div>
                    <div className="reconcile-stat-val">{formatCurrency(tracked.balance)}</div>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Actual Bank / Wallet Balance ({getCurrencySymbol().trim()})</label>
                  <input
                    type="number"
                    step="0.01"
                    className="form-input"
                    placeholder="e.g. 3420"
                    value={actualInput}
                    onChange={e => setActualInput(e.target.value)}
                    autoFocus
                  />
                </div>

                {isMatched && (
                  <div className="reconcile-result matched">
                    <CheckCircle2 size={16} />
                    <span>Your tracked balance matches 100%! Nothing to adjust.</span>
                  </div>
                )}

                {(needsExpense || needsIncome) && (
                  <div className={`reconcile-result ${needsExpense ? 'expense' : 'income'}`}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>
                      {needsExpense
                        ? `Unlogged spending detected: ${formatCurrency(absDiff)}`
                        : `Unlogged income / refund detected: ${formatCurrency(absDiff)}`}
                    </div>

                    <div className="form-row">
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">{needsExpense ? 'Category' : 'Source'}</label>
                        {needsExpense ? (
                          <select className="form-select" value={category} onChange={e => setCategory(e.target.value)}>
                            {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                        ) : (
                          <select className="form-select" value={source} onChange={e => setSource(e.target.value)}>
                            {MONEY_SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        )}
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label">Note</label>
                        <input
                          type="text"
                          className="form-input"
                          value={note}
                          onChange={e => setNote(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || loadingTotals || !hasValidActual || isMatched}
            >
              {saving
                ? 'Saving...'
                : needsExpense
                  ? `Log ${formatCurrency(absDiff)} Expense`
                  : needsIncome
                    ? `Log ${formatCurrency(absDiff)} Income`
                    : 'Enter Balance'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
