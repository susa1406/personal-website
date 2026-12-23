import { useState, useEffect, useRef, createContext, useContext } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState(null)
  const [recoveryMode, setRecoveryMode] = useState(false)
  const fetchedUserRef = useRef(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) fetchProfile(session.user.id, false)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true)
      }
      if (session?.user) {
        fetchProfile(session.user.id, false)
      } else {
        fetchedUserRef.current = null
        setProfile(null)
        setRecoveryMode(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function fetchProfile(userId, force = true) {
    if (!force && fetchedUserRef.current === userId) return
    fetchedUserRef.current = userId
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .single()
    if (error) {
      fetchedUserRef.current = null
      return
    }
    setProfile(data)
  }

  async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  }

  async function signUp(email, password, name) {
    const cleanName = (name || '').trim()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: cleanName ? { data: { name: cleanName } } : undefined,
    })
    if (error) throw error

    // Best-effort profile creation when immediate session is active
    if (data?.session && data?.user) {
      try {
        await supabase.from('profiles').upsert({
          user_id: data.user.id,
          name: cleanName || email.split('@')[0],
          email,
          updated_at: new Date().toISOString(),
        })
      } catch {
        // Non-blocking if profile upsert is deferred until first login
      }
    }
    return data
  }

  async function signOut() {
    setRecoveryMode(false)
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  async function requestPasswordReset(email) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    })
    if (error) throw error
  }

  async function resetPasswordWithOtp(email, token, newPassword) {
    setRecoveryMode(true)
    const { error: otpError } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'recovery',
    })
    if (otpError) {
      setRecoveryMode(false)
      throw otpError
    }

    const { error: pwdError } = await supabase.auth.updateUser({ password: newPassword })
    if (pwdError) throw pwdError
    setRecoveryMode(false)
  }

  async function completeRecovery(newPassword) {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error
    setRecoveryMode(false)
  }

  async function cancelRecovery() {
    setRecoveryMode(false)
    await supabase.auth.signOut()
  }

  async function updateProfile(updates) {
    const { data, error } = await supabase
      .from('profiles')
      .upsert({ user_id: user.id, ...updates, updated_at: new Date().toISOString() })
      .select()
    if (error) throw error
    setProfile(data[0])
    return data[0]
  }

  return (
    <AuthContext.Provider value={{
      user, profile, loading, recoveryMode,
      signIn, signUp, signOut, updateProfile, fetchProfile,
      requestPasswordReset, resetPasswordWithOtp, completeRecovery, cancelRecovery,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
