import { todayISO } from './helpers'

const PRESET_PREFIX = 'fintrack-presets'

export const DEFAULT_EXPENSE_PRESETS = [
  { id: 'exp-bus', label: 'Bus', amount: 30, category: 'Bus', note: 'Bus fare' },
  { id: 'exp-tea', label: 'Tea / Snacks', amount: 25, category: 'Snacks', note: 'Tea & snacks' },
  { id: 'exp-lunch', label: 'Lunch', amount: 80, category: 'Food', note: 'Lunch' },
  { id: 'exp-print', label: 'Print', amount: 20, category: 'Printing', note: 'Printing' },
]

export const DEFAULT_MONEY_PRESETS = [
  { id: 'mon-pocket', label: 'Pocket Money', amount: 500, source: 'Pocket Money', note: 'Pocket money' },
  { id: 'mon-family', label: 'Family', amount: 1000, source: 'Family', note: 'From family' },
  { id: 'mon-parents', label: 'Allowance', amount: 2000, source: 'Parents', note: 'Monthly allowance' },
]

const EXPENSE_KEYWORDS = [
  { words: ['bus', 'metro', 'shuttle'], category: 'Bus' },
  { words: ['auto', 'cab', 'uber', 'ola', 'rapido', 'train', 'petrol', 'diesel', 'fuel', 'parking', 'toll', 'taxi'], category: 'Transport' },
  { words: ['tea', 'chai', 'coffee', 'snack', 'biscuit', 'chips', 'juice', 'samosa', 'puff', 'ice', 'cake'], category: 'Snacks' },
  { words: ['food', 'lunch', 'dinner', 'breakfast', 'meal', 'canteen', 'hotel', 'swiggy', 'zomato', 'biryani', 'pizza', 'tiffin', 'grocery'], category: 'Food' },
  { words: ['notebook', 'pen', 'pencil', 'marker', 'stationery', 'paper'], category: 'Notebook' },
  { words: ['book', 'textbook', 'guide', 'novel'], category: 'Books' },
  { words: ['print', 'xerox', 'photocopy', 'scan', 'binding'], category: 'Printing' },
  { words: ['college', 'fee', 'exam', 'tuition', 'lab', 'hostel', 'seminar'], category: 'College' },
  { words: ['mobile', 'recharge', 'sim', 'data', 'wifi', 'broadband', 'airtel', 'jio', 'vi'], category: 'Mobile' },
  { words: ['personal', 'haircut', 'salon', 'gym', 'medicine', 'medical', 'clothes', 'shirt', 'shoes'], category: 'Personal' },
]

const MONEY_KEYWORDS = [
  { words: ['parent', 'parents', 'mom', 'dad', 'mother', 'father', 'home'], source: 'Parents' },
  { words: ['family', 'brother', 'sister', 'uncle', 'aunt', 'relative'], source: 'Family' },
  { words: ['pocket', 'allowance', 'stipend'], source: 'Pocket Money' },
  { words: ['scholar', 'scholarship', 'grant', 'prize', 'award'], source: 'Scholarship' },
]

export function inferExpenseCategory(text = '') {
  const lower = String(text).toLowerCase()
  for (const rule of EXPENSE_KEYWORDS) {
    if (rule.words.some(w => lower.includes(w))) return rule.category
  }
  return 'Other'
}

export function inferMoneySource(text = '') {
  const lower = String(text).toLowerCase()
  for (const rule of MONEY_KEYWORDS) {
    if (rule.words.some(w => lower.includes(w))) return rule.source
  }
  return 'Other'
}

function capitalizeWords(str) {
  return str.replace(/\b\w/g, c => c.toUpperCase())
}

/**
 * Parse rapid expense text like "tea 20, bus 30, lunch 120" or "200 petrol".
 * Returns array of { amount, category, date, note }.
 */
export function parseRapidExpenses(input, date = todayISO()) {
  if (!input || !input.trim()) return []
  const chunks = input.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)
  const items = []

  for (const chunk of chunks) {
    const match = chunk.match(/([0-9]+(?:\.[0-9]{1,2})?)/)
    if (!match) continue
    const amount = parseFloat(match[1])
    if (!amount || amount <= 0) continue

    const label = chunk
      .replace(match[0], '')
      .replace(/[₹$€£]/g, '')
      .replace(/\s+/g, ' ')
      .trim()

    const category = inferExpenseCategory(label)
    items.push({
      amount,
      category,
      date,
      note: label ? capitalizeWords(label) : category,
    })
  }
  return items
}

/**
 * Parse rapid income text like "parents 2000, refund 350".
 * Returns array of { amount, source, date, note }.
 */
export function parseRapidIncome(input, date = todayISO()) {
  if (!input || !input.trim()) return []
  const chunks = input.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)
  const items = []

  for (const chunk of chunks) {
    const match = chunk.match(/([0-9]+(?:\.[0-9]{1,2})?)/)
    if (!match) continue
    const amount = parseFloat(match[1])
    if (!amount || amount <= 0) continue

    const label = chunk
      .replace(match[0], '')
      .replace(/[₹$€£]/g, '')
      .replace(/\s+/g, ' ')
      .trim()

    const source = inferMoneySource(label)
    items.push({
      amount,
      source,
      date,
      note: label ? capitalizeWords(label) : source,
    })
  }
  return items
}

export function loadPresets(userId, kind) {
  const defaults = kind === 'money' ? DEFAULT_MONEY_PRESETS : DEFAULT_EXPENSE_PRESETS
  if (!userId) return defaults
  try {
    const raw = localStorage.getItem(`${PRESET_PREFIX}:${kind}:${userId}`)
    if (!raw) return defaults
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : defaults
  } catch {
    return defaults
  }
}

export function savePresets(userId, kind, presets) {
  if (!userId) return
  try {
    localStorage.setItem(`${PRESET_PREFIX}:${kind}:${userId}`, JSON.stringify(presets))
  } catch {}
}
