import { useState } from 'react'
import { Repeat, Plus, Trash2, Pause, Play, X } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  EXPENSE_CATEGORIES,
  MONEY_SOURCES,
  formatCurrency,
  formatDate,
  getCurrencySymbol,
  todayISO,
} from '../utils/helpers'
import {
  getRulesByKind,
  createRecurringRule,
  toggleRecurringRule,
  deleteRecurringRule,
  syncDueRecurringRules,
  getNextDueDisplayDate,
} from '../services/recurringService'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function RecurringRulesModal({ kind = 'expense', userId, onClose, onChanged }) {
  const isMoney = kind === 'money'
  const options = isMoney ? MONEY_SOURCES : EXPENSE_CATEGORIES
  const today = todayISO()
  const now = new Date()

  const [rules, setRules] = useState(() => getRulesByKind(userId, kind))
  const [amount, setAmount] = useState('')
  const [categoryOrSource, setCategoryOrSource] = useState(options[0])
  const [frequency, setFrequency] = useState('monthly')
  const [dayOfMonth, setDayOfMonth] = useState(now.getDate())
  const [dayOfWeek, setDayOfWeek] = useState(now.getDay())
  const [note, setNote] = useState('')
  const [logNowIfDue, setLogNowIfDue] = useState(true)
  const [saving, setSaving] = useState(false)

  function refreshRules() {
    setRules(getRulesByKind(userId, kind))
  }

  async function handleCreate(e) {
    e.preventDefault()
    const num = parseFloat(amount)
    if (!num || num <= 0) {
      toast.error('Enter a valid amount > 0')
      return
    }

    setSaving(true)
    try {
      createRecurringRule(
        userId,
        {
          kind,
          amount: num,
          categoryOrSource,
          frequency,
          dayOfMonth: Number(dayOfMonth),
          dayOfWeek: Number(dayOfWeek),
          startDate: today,
          note,
        },
        logNowIfDue
      )

      const syncResult = await syncDueRecurringRules(userId, today)
      refreshRules()
      setAmount('')
      setNote('')

      if (syncResult.totalGenerated > 0) {
        toast.success(`Rule saved & logged ${syncResult.totalGenerated} due entr${syncResult.totalGenerated === 1 ? 'y' : 'ies'}!`)
        onChanged?.()
      } else {
        toast.success('Recurring rule saved!')
        onChanged?.()
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save rule')
    } finally {
      setSaving(false)
    }
  }

  function handleToggle(ruleId) {
    toggleRecurringRule(userId, ruleId)
    refreshRules()
    toast.success('Rule status updated')
  }

  function handleDelete(ruleId) {
    deleteRecurringRule(userId, ruleId)
    refreshRules()
    toast.success('Recurring rule removed')
  }

  function describeSchedule(rule) {
    if (rule.frequency === 'daily') return 'Every day'
    if (rule.frequency === 'weekly') return `Every ${WEEKDAYS[rule.dayOfWeek] || 'week'}`
    return `Monthly on day ${rule.dayOfMonth || 1}`
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide">
        <div className="modal-header">
          <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Repeat size={17} color="var(--accent-red)" />
            <span>Auto-Recurring {isMoney ? 'Income' : 'Expenses'}</span>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <p className="feature-helper-text">
            Set fixed entries like rent, bus pass, WiFi, or monthly allowance once. FinTrack Pro logs them automatically whenever due.
          </p>

          <form onSubmit={handleCreate} className="recurring-form-box">
            <div className="form-row">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Amount ({getCurrencySymbol().trim()})</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-input"
                  placeholder={isMoney ? '2000' : '500'}
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">{isMoney ? 'Source' : 'Category'}</label>
                <select
                  className="form-select"
                  value={categoryOrSource}
                  onChange={e => setCategoryOrSource(e.target.value)}
                >
                  {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
            </div>

            <div className="form-row" style={{ marginTop: 10 }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Frequency</label>
                <select
                  className="form-select"
                  value={frequency}
                  onChange={e => setFrequency(e.target.value)}
                >
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                  <option value="daily">Daily</option>
                </select>
              </div>

              {frequency === 'monthly' && (
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Day of Month (1-31)</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    className="form-input"
                    value={dayOfMonth}
                    onChange={e => setDayOfMonth(e.target.value)}
                  />
                </div>
              )}

              {frequency === 'weekly' && (
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Weekday</label>
                  <select
                    className="form-select"
                    value={dayOfWeek}
                    onChange={e => setDayOfWeek(Number(e.target.value))}
                  >
                    {WEEKDAYS.map((name, idx) => (
                      <option key={name} value={idx}>{name}</option>
                    ))}
                  </select>
                </div>
              )}

              {frequency === 'daily' && (
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Note (optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={isMoney ? 'Daily stipend' : 'Daily commute'}
                    value={note}
                    onChange={e => setNote(e.target.value)}
                  />
                </div>
              )}
            </div>

            {frequency !== 'daily' && (
              <div className="form-group" style={{ marginTop: 10, marginBottom: 0 }}>
                <label className="form-label">Note (optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={isMoney ? 'Monthly allowance / salary' : 'Hostel rent / WiFi / Bus pass'}
                  value={note}
                  onChange={e => setNote(e.target.value)}
                />
              </div>
            )}

            <div className="recurring-form-footer">
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={logNowIfDue}
                  onChange={e => setLogNowIfDue(e.target.checked)}
                />
                <span>Log today&apos;s entry if due today</span>
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                <Plus size={14} /> {saving ? 'Saving...' : 'Add Rule'}
              </button>
            </div>
          </form>

          <div className="recurring-list">
            {rules.length === 0 ? (
              <div className="recurring-empty">
                No recurring {isMoney ? 'income' : 'expense'} rules yet. Add one above to automate repeated entries.
              </div>
            ) : (
              rules.map(rule => {
                const nextDue = getNextDueDisplayDate(rule, today)
                return (
                  <div key={rule.id} className={`recurring-item ${rule.active ? '' : 'paused'}`}>
                    <div className="recurring-item-main">
                      <div className="recurring-item-title">
                        <span className={`badge ${isMoney ? 'badge-green' : 'badge-red'}`}>
                          {rule.categoryOrSource}
                        </span>
                        <strong>{formatCurrency(rule.amount)}</strong>
                        {rule.note && <span className="recurring-item-note">· {rule.note}</span>}
                      </div>
                      <div className="recurring-item-meta">
                        <span>{describeSchedule(rule)}</span>
                        {rule.active && nextDue && <span>· Next: {formatDate(nextDue)}</span>}
                        {!rule.active && <span>· Paused</span>}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost btn-sm"
                        onClick={() => handleToggle(rule.id)}
                        title={rule.active ? 'Pause rule' : 'Resume rule'}
                      >
                        {rule.active ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn-icon btn-danger btn-sm"
                        onClick={() => handleDelete(rule.id)}
                        title="Delete rule"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
