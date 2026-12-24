import { useState, useEffect, useMemo } from 'react'
import { Zap, SlidersHorizontal, Plus, X, Send } from 'lucide-react'
import {
  EXPENSE_CATEGORIES,
  MONEY_SOURCES,
  formatCurrency,
  getCurrencySymbol,
  todayISO,
} from '../utils/helpers'
import {
  loadPresets,
  savePresets,
  parseRapidExpenses,
  parseRapidIncome,
} from '../utils/quickEntryParser'
import { expenseService } from '../services/expenseService'
import { moneyService } from '../services/moneyService'
import toast from 'react-hot-toast'

export default function QuickEntryBar({ kind = 'expense', userId, onLogged }) {
  const isMoney = kind === 'money'
  const [presets, setPresets] = useState(() => loadPresets(userId, kind))
  const [editing, setEditing] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [rapidText, setRapidText] = useState('')
  const [submittingRapid, setSubmittingRapid] = useState(false)

  // New preset form state
  const [newLabel, setNewLabel] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [newTag, setNewTag] = useState(isMoney ? 'Pocket Money' : 'Food')

  useEffect(() => {
    setPresets(loadPresets(userId, kind))
  }, [userId, kind])

  const parsedItems = useMemo(() => {
    return isMoney ? parseRapidIncome(rapidText) : parseRapidExpenses(rapidText)
  }, [rapidText, isMoney])

  async function handlePresetTap(preset) {
    if (!userId || busyId) return
    setBusyId(preset.id)
    try {
      const base = {
        user_id: userId,
        amount: parseFloat(preset.amount),
        date: todayISO(),
        note: preset.note || preset.label,
      }
      const res = isMoney
        ? await moneyService.addWithOffline(userId, { ...base, source: preset.source || 'Other' })
        : await expenseService.addWithOffline(userId, { ...base, category: preset.category || 'Other' })

      toast.success(
        res.offline
          ? `Saved offline (${preset.label}) — will auto-sync!`
          : `Logged ${preset.label} (${formatCurrency(preset.amount)})`
      )
      window.dispatchEvent(new Event('jarvis-data-updated'))
      if (onLogged) onLogged()
    } catch (err) {
      toast.error(err.message || 'Could not log entry')
    } finally {
      setBusyId(null)
    }
  }

  async function handleRapidSubmit(e) {
    e.preventDefault()
    if (!userId || parsedItems.length === 0 || submittingRapid) return
    setSubmittingRapid(true)
    try {
      const payloads = parsedItems.map(item => ({ ...item, user_id: userId }))
      const res = isMoney
        ? await moneyService.addBatchWithOffline(userId, payloads)
        : await expenseService.addBatchWithOffline(userId, payloads)

      const count = payloads.length
      toast.success(
        res.offline
          ? `Saved ${count} item${count > 1 ? 's' : ''} offline — will auto-sync!`
          : `Logged ${count} item${count > 1 ? 's' : ''}!`
      )
      setRapidText('')
      window.dispatchEvent(new Event('jarvis-data-updated'))
      if (onLogged) onLogged()
    } catch (err) {
      toast.error(err.message || 'Failed to log items')
    } finally {
      setSubmittingRapid(false)
    }
  }

  function handleAddPreset(e) {
    e.preventDefault()
    const amt = parseFloat(newAmount)
    if (!newLabel.trim() || isNaN(amt) || amt <= 0) {
      toast.error('Enter preset label and valid amount')
      return
    }
    const created = {
      id: `custom-${Date.now()}`,
      label: newLabel.trim(),
      amount: amt,
      note: newLabel.trim(),
      ...(isMoney ? { source: newTag } : { category: newTag }),
    }
    const next = [...presets, created]
    setPresets(next)
    savePresets(userId, kind, next)
    setNewLabel('')
    setNewAmount('')
    toast.success('1-tap preset saved!')
  }

  function handleDeletePreset(id) {
    const next = presets.filter(p => p.id !== id)
    setPresets(next)
    savePresets(userId, kind, next)
  }

  const tagOptions = isMoney ? MONEY_SOURCES : EXPENSE_CATEGORIES
  const sym = getCurrencySymbol().trim()

  return (
    <div className="card quick-entry-card">
      <div className="quick-entry-top">
        <div className="quick-entry-title">
          <Zap size={14} color="var(--accent-red)" />
          <span>1-Tap Presets &amp; Rapid Entry</span>
        </div>
        <button
          type="button"
          className={`btn btn-ghost btn-sm ${editing ? 'active-preset-edit' : ''}`}
          onClick={() => setEditing(v => !v)}
          style={{ padding: '4px 10px', fontSize: 11 }}
        >
          <SlidersHorizontal size={12} />
          {editing ? 'Done' : 'Edit Presets'}
        </button>
      </div>

      {/* 1-Tap Presets */}
      <div className="quick-presets-row">
        {presets.map(preset => (
          <div key={preset.id} className="preset-chip-wrap">
            <button
              type="button"
              className="preset-chip"
              disabled={busyId === preset.id || editing}
              onClick={() => handlePresetTap(preset)}
              title={`Tap to log ${preset.label} (${formatCurrency(preset.amount)})`}
            >
              <span>{preset.label}</span>
              <span className="preset-amt">{formatCurrency(preset.amount)}</span>
            </button>
            {editing && (
              <button
                type="button"
                className="preset-remove-btn"
                onClick={() => handleDeletePreset(preset.id)}
                aria-label={`Remove ${preset.label}`}
              >
                <X size={11} />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Add Custom Preset Form */}
      {editing && (
        <form className="preset-add-form" onSubmit={handleAddPreset}>
          <input
            type="text"
            className="form-input"
            placeholder={isMoney ? 'Label (e.g. Freelance)' : 'Label (e.g. Coffee)'}
            value={newLabel}
            onChange={e => setNewLabel(e.target.value)}
          />
          <input
            type="number"
            min="1"
            step="0.01"
            className="form-input"
            placeholder={`Amount (${sym})`}
            value={newAmount}
            onChange={e => setNewAmount(e.target.value)}
          />
          <select
            className="form-select"
            value={newTag}
            onChange={e => setNewTag(e.target.value)}
          >
            {tagOptions.map(t => <option key={t}>{t}</option>)}
          </select>
          <button type="submit" className="btn btn-primary btn-sm">
            <Plus size={13} /> Save
          </button>
        </form>
      )}

      {/* Rapid Multi-Entry Line */}
      <form className="rapid-form" onSubmit={handleRapidSubmit}>
        <input
          type="text"
          className="form-input rapid-input"
          placeholder={
            isMoney
              ? 'Rapid type: "parents 2000, refund 350" then press Enter'
              : 'Rapid type: "tea 20, bus 30, lunch 120" then press Enter'
          }
          value={rapidText}
          onChange={e => setRapidText(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm rapid-submit-btn"
          disabled={parsedItems.length === 0 || submittingRapid}
        >
          <Send size={13} />
          {parsedItems.length > 0 ? `Log (${parsedItems.length})` : 'Log'}
        </button>
      </form>

      {/* Live Parsed Preview */}
      {parsedItems.length > 0 && (
        <div className="rapid-preview-row">
          {parsedItems.map((item, i) => (
            <span key={i} className="rapid-preview-chip">
              <strong>{isMoney ? item.source : item.category}</strong> · {formatCurrency(item.amount)}
              {item.note && item.note !== (isMoney ? item.source : item.category) ? ` (${item.note})` : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
