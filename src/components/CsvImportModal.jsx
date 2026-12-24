import { useState, useMemo } from 'react'
import { Upload, FileSpreadsheet, X, Check } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  EXPENSE_CATEGORIES,
  MONEY_SOURCES,
  formatCurrency,
  formatDate,
} from '../utils/helpers'
import { parseStatementCsv } from '../utils/statementParser'
import { expenseService } from '../services/expenseService'
import { moneyService } from '../services/moneyService'

export default function CsvImportModal({
  kind = 'expense',
  userId,
  existingRecords = [],
  onClose,
  onImported,
}) {
  const [csvText, setCsvText] = useState('')
  const [rows, setRows] = useState([])
  const [kindFilter, setKindFilter] = useState('all')
  const [importing, setImporting] = useState(false)

  function loadCsvContent(text) {
    setCsvText(text)
    const parsed = parseStatementCsv(text, kind, existingRecords)
    setRows(parsed.rows)
    if (parsed.rows.length === 0 && text.trim()) {
      toast.error('No valid transaction rows detected. Check CSV headers (Date, Narration, Amount/Debit/Credit).')
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => loadCsvContent(String(ev.target?.result || ''))
    reader.onerror = () => toast.error('Could not read file')
    reader.readAsText(file)
  }

  const visibleRows = useMemo(() => {
    if (kindFilter === 'all') return rows
    return rows.filter(r => r.kind === kindFilter)
  }, [rows, kindFilter])

  const selectedRows = useMemo(() => rows.filter(r => r.selected), [rows])
  const selectedTotal = useMemo(
    () => selectedRows.reduce((sum, r) => sum + Number(r.amount || 0), 0),
    [selectedRows]
  )

  const hasBothKinds = useMemo(() => {
    const hasExp = rows.some(r => r.kind === 'expense')
    const hasMon = rows.some(r => r.kind === 'money')
    return hasExp && hasMon
  }, [rows])

  function updateRow(rowId, patch) {
    setRows(prev => prev.map(r => (r.rowId === rowId ? { ...r, ...patch } : r)))
  }

  function setSelectionForVisible(selected) {
    const visibleSet = new Set(visibleRows.map(r => r.rowId))
    setRows(prev => prev.map(r => (visibleSet.has(r.rowId) ? { ...r, selected } : r)))
  }

  async function handleImport() {
    if (selectedRows.length === 0) {
      toast.error('Select at least one row to import')
      return
    }
    setImporting(true)
    try {
      const expensePayloads = selectedRows
        .filter(r => r.kind !== 'money')
        .map(r => ({
          user_id: userId,
          amount: Number(r.amount),
          category: r.category || 'Other',
          date: r.date,
          note: r.note || '',
        }))

      const moneyPayloads = selectedRows
        .filter(r => r.kind === 'money')
        .map(r => ({
          user_id: userId,
          amount: Number(r.amount),
          source: r.source || 'Other',
          date: r.date,
          note: r.note || '',
        }))

      let offlineUsed = false
      if (expensePayloads.length > 0) {
        const res = await expenseService.addBatchWithOffline(userId, expensePayloads)
        if (res.offline) offlineUsed = true
      }
      if (moneyPayloads.length > 0) {
        const res = await moneyService.addBatchWithOffline(userId, moneyPayloads)
        if (res.offline) offlineUsed = true
      }

      toast.success(
        offlineUsed
          ? `Saved ${selectedRows.length} entries offline — will auto-sync!`
          : `Imported ${selectedRows.length} transaction${selectedRows.length === 1 ? '' : 's'}!`
      )
      window.dispatchEvent(new CustomEvent('jarvis-data-updated'))
      onImported?.()
    } catch (err) {
      toast.error(err.message || 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide">
        <div className="modal-header">
          <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileSpreadsheet size={17} color="var(--accent-red)" />
            <span>Import Bank / UPI CSV Statement</span>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <p className="feature-helper-text">
            Upload a bank or UPI statement CSV (or paste CSV rows). Categories and probable duplicates are detected automatically before saving.
          </p>

          <div className="csv-upload-controls">
            <label className="btn btn-secondary btn-sm csv-file-label">
              <Upload size={14} /> Choose .CSV File
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
            </label>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Supports Date, Narration/Note, Debit/Withdrawal, Credit/Deposit, Amount, Type (DR/CR)
            </span>
          </div>

          <textarea
            className="form-input csv-paste-area"
            rows={4}
            placeholder={'Or paste CSV here, e.g.:\nDate,Narration,Debit,Credit\n24/12/2026,UPI/SWIGGY ORDER,185,\n24/12/2026,FROM PARENTS,,2000'}
            value={csvText}
            onChange={e => loadCsvContent(e.target.value)}
          />

          {rows.length > 0 && (
            <>
              <div className="csv-toolbar">
                <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                  {hasBothKinds && (
                    <>
                      <button
                        type="button"
                        className={`filter-chip ${kindFilter === 'all' ? 'active' : ''}`}
                        onClick={() => setKindFilter('all')}
                      >
                        All ({rows.length})
                      </button>
                      <button
                        type="button"
                        className={`filter-chip ${kindFilter === 'expense' ? 'active' : ''}`}
                        onClick={() => setKindFilter('expense')}
                      >
                        Expenses ({rows.filter(r => r.kind === 'expense').length})
                      </button>
                      <button
                        type="button"
                        className={`filter-chip ${kindFilter === 'money' ? 'active' : ''}`}
                        onClick={() => setKindFilter('money')}
                      >
                        Income ({rows.filter(r => r.kind === 'money').length})
                      </button>
                    </>
                  )}
                </div>

                <div className="flex gap-2">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectionForVisible(true)}>
                    Select All
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectionForVisible(false)}>
                    Clear
                  </button>
                </div>
              </div>

              <div className="csv-preview-table-wrap">
                <table className="table csv-preview-table">
                  <thead>
                    <tr>
                      <th style={{ width: 34 }} />
                      <th>Date</th>
                      <th>Type</th>
                      <th>Category / Source</th>
                      <th>Amount</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map(row => (
                      <tr key={row.rowId} className={row.selected ? '' : 'csv-row-dim'}>
                        <td>
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={e => updateRow(row.rowId, { selected: e.target.checked })}
                          />
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{formatDate(row.date)}</td>
                        <td>
                          <select
                            className="form-select csv-inline-select"
                            value={row.kind}
                            onChange={e => updateRow(row.rowId, { kind: e.target.value })}
                          >
                            <option value="expense">Expense</option>
                            <option value="money">Income</option>
                          </select>
                        </td>
                        <td>
                          {row.kind === 'money' ? (
                            <select
                              className="form-select csv-inline-select"
                              value={row.source}
                              onChange={e => updateRow(row.rowId, { source: e.target.value })}
                            >
                              {MONEY_SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                          ) : (
                            <select
                              className="form-select csv-inline-select"
                              value={row.category}
                              onChange={e => updateRow(row.rowId, { category: e.target.value })}
                            >
                              {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                          )}
                        </td>
                        <td style={{ fontWeight: 600, color: row.kind === 'money' ? 'var(--success)' : 'var(--error)', whiteSpace: 'nowrap' }}>
                          {formatCurrency(row.amount)}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="text"
                              className="form-input csv-inline-input"
                              value={row.note}
                              onChange={e => updateRow(row.rowId, { note: e.target.value })}
                            />
                            {row.duplicate && (
                              <span className="badge badge-gold" style={{ fontSize: 10, padding: '2px 6px', whiteSpace: 'nowrap' }}>
                                Possible match
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {rows.length > 0 && `${selectedRows.length} selected · Total ${formatCurrency(selectedTotal)}`}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={importing || selectedRows.length === 0}
              onClick={handleImport}
            >
              <Check size={15} /> {importing ? 'Importing...' : `Import ${selectedRows.length || ''} Entries`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
