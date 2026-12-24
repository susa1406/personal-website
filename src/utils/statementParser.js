import { EXPENSE_CATEGORIES, MONEY_SOURCES, todayISO } from './helpers'
import { inferExpenseCategory, inferMoneySource } from './quickEntryParser'

const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', sept: '09', oct: '10', nov: '11', dec: '12',
}

function splitCsvLine(line, delimiter = ',') {
  const cells = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

function detectDelimiter(line) {
  const commas = (line.match(/,/g) || []).length
  const semis = (line.match(/;/g) || []).length
  const tabs = (line.match(/\t/g) || []).length
  if (tabs > commas && tabs >= semis) return '\t'
  if (semis > commas) return ';'
  return ','
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

export function normalizeStatementDate(raw) {
  if (!raw) return null
  const text = String(raw).trim().split(/\s+/)[0].replace(/['"]/g, '')
  if (!text) return null

  // YYYY-MM-DD or YYYY/MM/DD
  let m = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
  if (m) {
    return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  m = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/)
  if (m) {
    let year = m[3]
    if (year.length === 2) year = `20${year}`
    const day = Number(m[1])
    const month = Number(m[2])
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`
    }
  }

  // DD-MMM-YYYY or DD/MMM/YYYY or DD-MMM-YY
  const fullTrimmed = String(raw).trim().replace(/['"]/g, '')
  m = fullTrimmed.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,4})[-\s/](\d{2,4})$/)
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()]
    if (mon) {
      let year = m[3]
      if (year.length === 2) year = `20${year}`
      return `${year}-${mon}-${pad2(Number(m[1]))}`
    }
  }

  return null
}

function parseAmountValue(raw) {
  if (raw === null || raw === undefined) return { value: 0, sign: 0 }
  const str = String(raw).trim()
  if (!str || str === '-' || str === '--') return { value: 0, sign: 0 }

  const lower = str.toLowerCase()
  let sign = 0
  if (lower.includes('dr') || str.startsWith('-') || (str.startsWith('(') && str.endsWith(')'))) {
    sign = -1
  } else if (lower.includes('cr') || str.startsWith('+')) {
    sign = 1
  }

  const cleaned = str.replace(/[^0-9.]/g, '')
  const num = parseFloat(cleaned)
  if (!num || Number.isNaN(num) || num <= 0) return { value: 0, sign: 0 }
  return { value: Math.round(num * 100) / 100, sign }
}

function findColumnIndex(headers, patterns) {
  for (const pat of patterns) {
    const idx = headers.findIndex(h => pat.test(h))
    if (idx !== -1) return idx
  }
  return -1
}

function locateHeaderRow(lines) {
  const limit = Math.min(lines.length, 30)
  for (let i = 0; i < limit; i++) {
    const delim = detectDelimiter(lines[i])
    const cols = splitCsvLine(lines[i], delim).map(c => c.toLowerCase().trim())
    const hasDate = cols.some(c => /date|time|txn/.test(c))
    const hasMoney = cols.some(c => /amount|debit|credit|withdrawal|deposit|dr|cr|spent|received/.test(c))
    if (hasDate && hasMoney && cols.length >= 2) {
      return { index: i, delimiter: delim, headers: cols }
    }
  }
  // Fallback: first non-empty line
  const delim = detectDelimiter(lines[0] || ',')
  return {
    index: 0,
    delimiter: delim,
    headers: splitCsvLine(lines[0] || '', delim).map(c => c.toLowerCase().trim()),
  }
}

function cleanNarration(text) {
  return String(text || '')
    .replace(/\b(upi|imps|neft|rtgs|pos|atm)\b[-/:]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

/**
 * Parse Bank / UPI / FinTrack CSV text into structured candidate transactions.
 * Returns { rows, detectedSummary: { totalRows, expenseCount, moneyCount, duplicateCount } }.
 */
export function parseStatementCsv(csvText, defaultKind = 'expense', existingRecords = []) {
  if (!csvText || !csvText.trim()) {
    return { rows: [], detectedSummary: { totalRows: 0, expenseCount: 0, moneyCount: 0, duplicateCount: 0 } }
  }

  const stripped = csvText.replace(/^\uFEFF/, '')
  const lines = stripped.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (lines.length < 2) {
    return { rows: [], detectedSummary: { totalRows: 0, expenseCount: 0, moneyCount: 0, duplicateCount: 0 } }
  }

  const { index: headerIdx, delimiter, headers } = locateHeaderRow(lines)

  const dateCol = findColumnIndex(headers, [/^date$/, /txn\s*date/, /transaction\s*date/, /value\s*date/, /date/])
  const noteCol = findColumnIndex(headers, [/^note$/, /narration/, /description/, /particulars/, /remarks/, /merchant/, /details/, /title/, /memo/])
  const debitCol = findColumnIndex(headers, [/withdrawal/, /^debit$/, /debit\s*amt/, /\bdr\b/, /spent/, /paid/])
  const creditCol = findColumnIndex(headers, [/deposit/, /^credit$/, /credit\s*amt/, /\bcr\b/, /received/])
  const amountCol = findColumnIndex(headers, [/^amount$/, /txn\s*amount/, /transaction\s*amount/, /amount/])
  const typeCol = findColumnIndex(headers, [/^type$/, /dr\s*\/\s*cr/, /cr\s*\/\s*dr/, /txn\s*type/, /mode/])
  const categoryCol = findColumnIndex(headers, [/^category$/])
  const sourceCol = findColumnIndex(headers, [/^source$/])

  const existingIndex = new Set(
    (existingRecords || []).map(r => `${r.date}|${Number(r.amount || 0).toFixed(2)}`)
  )

  const rows = []
  let expenseCount = 0
  let moneyCount = 0
  let duplicateCount = 0

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter)
    if (cells.length < 2) continue

    const parsedDate = dateCol >= 0 ? normalizeStatementDate(cells[dateCol]) : todayISO()
    if (dateCol >= 0 && !parsedDate) continue // skip summary/footer lines

    const rawNote = noteCol >= 0 ? cells[noteCol] : ''
    const note = cleanNarration(rawNote) || 'Imported transaction'

    let kind = defaultKind
    let amount = 0

    if (debitCol >= 0 || creditCol >= 0) {
      const debit = debitCol >= 0 ? parseAmountValue(cells[debitCol]).value : 0
      const credit = creditCol >= 0 ? parseAmountValue(cells[creditCol]).value : 0
      if (debit > 0 && credit === 0) {
        kind = 'expense'
        amount = debit
      } else if (credit > 0 && debit === 0) {
        kind = 'money'
        amount = credit
      } else if (debit > 0) {
        kind = 'expense'
        amount = debit
      }
    }

    if (amount === 0 && amountCol >= 0) {
      const parsedAmt = parseAmountValue(cells[amountCol])
      amount = parsedAmt.value
      const typeVal = typeCol >= 0 ? String(cells[typeCol] || '').toLowerCase() : ''

      if (/debit|\bdr\b|out|expense|paid/.test(typeVal) || parsedAmt.sign < 0) {
        kind = 'expense'
      } else if (/credit|\bcr\b|in|income|received/.test(typeVal) || parsedAmt.sign > 0) {
        kind = 'money'
      } else if (sourceCol >= 0 && cells[sourceCol]) {
        kind = 'money'
      } else if (categoryCol >= 0 && cells[categoryCol]) {
        kind = 'expense'
      } else {
        kind = defaultKind
      }
    }

    if (!amount || amount <= 0) continue

    const explicitCategory = categoryCol >= 0 ? cells[categoryCol]?.trim() : ''
    const explicitSource = sourceCol >= 0 ? cells[sourceCol]?.trim() : ''

    const category = EXPENSE_CATEGORIES.includes(explicitCategory)
      ? explicitCategory
      : inferExpenseCategory(note)

    const source = MONEY_SOURCES.includes(explicitSource)
      ? explicitSource
      : inferMoneySource(note)

    const date = parsedDate || todayISO()
    const isDuplicate = existingIndex.has(`${date}|${amount.toFixed(2)}`)
    if (isDuplicate) duplicateCount++
    if (kind === 'money') moneyCount++
    else expenseCount++

    rows.push({
      rowId: `csv-${i}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      date,
      amount,
      category,
      source,
      note,
      duplicate: isDuplicate,
      selected: !isDuplicate,
    })
  }

  return {
    rows,
    detectedSummary: {
      totalRows: rows.length,
      expenseCount,
      moneyCount,
      duplicateCount,
    },
  }
}
