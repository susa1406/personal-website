import { supabase } from '../lib/supabase'

/** Compute all-time and current-month totals from money_received rows. */
export function computeMoneySummary(rows = []) {
  const now = new Date()
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  let total = 0
  let monthly = 0

  for (const r of rows) {
    const amt = parseFloat(r.amount || 0)
    total += amt
    if (r.date && r.date.startsWith(currentYM)) {
      monthly += amt
    }
  }

  return { total, monthly }
}

export const moneyService = {
  async getAll(userId) {
    const { data, error } = await supabase
      .from('money_received')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
    if (error) throw error
    return data
  },

  async getMonthly(userId, year, month) {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`
    const endDate = new Date(year, month, 0).toISOString().split('T')[0]
    const { data, error } = await supabase
      .from('money_received')
      .select('*')
      .eq('user_id', userId)
      .gte('date', startDate)
      .lte('date', endDate)
      .order('date', { ascending: false })
    if (error) throw error
    return data
  },

  async getTotalReceived(userId) {
    const { data, error } = await supabase
      .from('money_received')
      .select('amount')
      .eq('user_id', userId)
    if (error) throw error
    return data.reduce((sum, r) => sum + parseFloat(r.amount || 0), 0)
  },

  async getSummary(userId) {
    const { data, error } = await supabase
      .from('money_received')
      .select('amount, date')
      .eq('user_id', userId)
    if (error) throw error
    return computeMoneySummary(data)
  },

  async getMonthlyTotal(userId) {
    const now = new Date()
    const year = now.getFullYear()
    const month = now.getMonth() + 1
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`
    const endDate = new Date(year, month, 0).toISOString().split('T')[0]
    const { data, error } = await supabase
      .from('money_received')
      .select('amount')
      .eq('user_id', userId)
      .gte('date', startDate)
      .lte('date', endDate)
    if (error) throw error
    return data.reduce((sum, r) => sum + parseFloat(r.amount || 0), 0)
  },

  async add(record) {
    const { data, error } = await supabase
      .from('money_received')
      .insert([record])
      .select()
    if (error) throw error
    return data[0]
  },

  async update(id, updates) {
    const { data, error } = await supabase
      .from('money_received')
      .update(updates)
      .eq('id', id)
      .select()
    if (error) throw error
    return data[0]
  },

  async delete(id) {
    const { error } = await supabase
      .from('money_received')
      .delete()
      .eq('id', id)
    if (error) throw error
  },
}
