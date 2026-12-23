import { useState, useEffect } from 'react'
import { Eye, EyeOff, TrendingUp, AlertCircle, CheckCircle2, Mail, ArrowLeft, KeyRound } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import toast from 'react-hot-toast'

export default function Login() {
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'forgot'
  const [forgotStep, setForgotStep] = useState('email') // 'email' | 'otp'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [showOtpEntry, setShowOtpEntry] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const {
    user,
    recoveryMode,
    signIn,
    signUp,
    requestPasswordReset,
    resetPasswordWithOtp,
    completeRecovery,
    cancelRecovery,
  } = useAuth()

  useEffect(() => {
    if (resendCooldown <= 0) return
    const id = setTimeout(() => setResendCooldown(c => c - 1), 1000)
    return () => clearTimeout(id)
  }, [resendCooldown])

  function switchMode(next) {
    setMode(next)
    setForgotStep('email')
    setShowOtpEntry(false)
    setError('')
    setNotice('')
    setOtp('')
    setConfirmPassword('')
  }

  async function handleLoginOrSignup(e) {
    e.preventDefault()
    setError('')
    setNotice('')

    if (mode === 'signup' && !name.trim()) {
      setError('Full name is required.')
      return
    }
    if (!email.trim() || !password) {
      setError('Email and password are required.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setLoading(true)
    try {
      if (mode === 'login') {
        await signIn(email.trim(), password)
        toast.success('Welcome back!')
      } else {
        const res = await signUp(email.trim(), password, name.trim())
        if (res?.session) {
          toast.success('Account created! Welcome to FinTrack Pro.')
        } else {
          setNotice('Account created! Please check your email to verify your address, then sign in.')
          setMode('login')
          setPassword('')
        }
      }
    } catch (err) {
      setError(err.message || 'Authentication failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSendResetOtp(e) {
    if (e) e.preventDefault()
    setError('')
    setNotice('')
    if (!email.trim()) {
      setError('Please enter your registered email address.')
      return
    }
    setLoading(true)
    try {
      await requestPasswordReset(email.trim())
      setForgotStep('otp')
      setResendCooldown(30)
      setNotice('Reset link sent! Open your email and click the "Reset password" link to choose a new password.')
      toast.success('Reset link sent to your email')
    } catch (err) {
      setError(err.message || 'Failed to send reset email. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyOtpReset(e) {
    e.preventDefault()
    setError('')
    setNotice('')

    const cleanOtp = otp.replace(/\s+/g, '')
    if (!cleanOtp || cleanOtp.length < 6) {
      setError('Enter the verification OTP code from your email.')
      return
    }
    if (password.length < 6) {
      setError('New password must be at least 6 characters.')
      return
    }

    setLoading(true)
    try {
      await resetPasswordWithOtp(email.trim(), cleanOtp, password)
      toast.success('Password reset successful! Welcome back.')
    } catch (err) {
      setError(err.message || 'Invalid or expired OTP. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleCompleteLinkRecovery(e) {
    e.preventDefault()
    setError('')
    setNotice('')

    if (password.length < 6) {
      setError('New password must be at least 6 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    try {
      await completeRecovery(password)
      toast.success('Password updated! Welcome back.')
    } catch (err) {
      setError(err.message || 'Could not update password. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const supportUrl = "mailto:susaprogramer@gmail.com?subject=FinTrack%20Pro%20Support&body=Hi%20Support%20Team%2C%0A%0AI%20need%20assistance%20with%20my%20FinTrack%20Pro%20account.%0A"
  const isLinkRecovery = Boolean(recoveryMode && user)

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <div className="login-icon">
            <TrendingUp size={30} color="#fff" />
          </div>
          <div className="login-title">FinTrack Pro</div>
          <div className="login-subtitle">Finance &amp; Productivity Suite</div>
        </div>

        {/* Recovery via email link */}
        {isLinkRecovery ? (
          <form className="login-form" onSubmit={handleCompleteLinkRecovery} noValidate>
            <div className="auth-recovery-head">
              <KeyRound size={16} color="var(--accent-red)" />
              <span>Set a New Password</span>
            </div>

            {error && (
              <div className="auth-alert auth-alert-error">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">New Password</label>
              <div className="password-wrapper">
                <input
                  type={showPwd ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Minimum 6 characters"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  style={{ paddingRight: 40 }}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPwd(v => !v)}
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Confirm Password</label>
              <input
                type={showPwd ? 'text' : 'password'}
                className="form-input"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>

            <button type="submit" className="btn btn-primary login-btn" disabled={loading}>
              {loading ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                  UPDATING...
                </span>
              ) : 'UPDATE PASSWORD'}
            </button>

            <button
              type="button"
              className="auth-back-btn"
              onClick={cancelRecovery}
              disabled={loading}
            >
              <ArrowLeft size={14} /> Back to Sign In
            </button>
          </form>
        ) : mode === 'forgot' ? (
          /* Forgot Password + Email OTP Flow */
          <form
            className="login-form"
            onSubmit={forgotStep === 'email' ? handleSendResetOtp : handleVerifyOtpReset}
            noValidate
          >
            <div className="auth-back-row">
              <button
                type="button"
                className="auth-back-btn"
                onClick={() => switchMode('login')}
              >
                <ArrowLeft size={14} /> Back to Sign In
              </button>
              <span className="auth-step-badge">
                {forgotStep === 'email' ? 'Step 1 of 2' : 'Step 2 of 2'}
              </span>
            </div>

            {error && (
              <div className="auth-alert auth-alert-error">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="auth-alert auth-alert-success">
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                <span>{notice}</span>
              </div>
            )}

            {forgotStep === 'email' ? (
              <>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Registered Email</label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="name@company.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                  <div className="form-hint">
                    We&apos;ll send a password reset link to your email address.
                  </div>
                </div>

                <button type="submit" className="btn btn-primary login-btn" disabled={loading}>
                  {loading ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                      SENDING RESET LINK...
                    </span>
                  ) : 'SEND RESET LINK'}
                </button>
              </>
            ) : (
              <>
                <div className="auth-email-pill">
                  <span>Sent to <strong>{email.trim()}</strong></span>
                  <button
                    type="button"
                    className="forgot-link"
                    onClick={() => { setForgotStep('email'); setShowOtpEntry(false); setError(''); setNotice('') }}
                  >
                    Change
                  </button>
                </div>

                <div className="auth-resend-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="forgot-link"
                    disabled={loading || resendCooldown > 0}
                    onClick={() => handleSendResetOtp()}
                  >
                    {resendCooldown > 0 ? `Resend email in ${resendCooldown}s` : 'Resend email'}
                  </button>
                  <button
                    type="button"
                    className="forgot-link"
                    onClick={() => { setShowOtpEntry(v => !v); setError('') }}
                  >
                    {showOtpEntry ? 'Hide OTP entry' : 'Have an OTP code?'}
                  </button>
                </div>

                {showOtpEntry && (
                  <>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Email OTP Code</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}
                        className="form-input otp-input"
                        placeholder="Enter OTP code"
                        value={otp}
                        onChange={e => setOtp(e.target.value.replace(/[^0-9]/g, ''))}
                        required
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">New Password</label>
                      <div className="password-wrapper">
                        <input
                          type={showPwd ? 'text' : 'password'}
                          className="form-input"
                          placeholder="Minimum 6 characters"
                          value={password}
                          onChange={e => setPassword(e.target.value)}
                          autoComplete="new-password"
                          required
                          style={{ paddingRight: 40 }}
                        />
                        <button
                          type="button"
                          className="password-toggle"
                          onClick={() => setShowPwd(v => !v)}
                          aria-label={showPwd ? 'Hide password' : 'Show password'}
                        >
                          {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <button type="submit" className="btn btn-primary login-btn" disabled={loading}>
                      {loading ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                          VERIFYING...
                        </span>
                      ) : 'VERIFY & RESET PASSWORD'}
                    </button>
                  </>
                )}
              </>
            )}
          </form>
        ) : (
          /* Standard Sign In / Create Account */
          <>
            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
                onClick={() => switchMode('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
                onClick={() => switchMode('signup')}
              >
                Create Account
              </button>
            </div>

            <form className="login-form" onSubmit={handleLoginOrSignup} noValidate>
              {error && (
                <div className="auth-alert auth-alert-error">
                  <AlertCircle size={16} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="auth-alert auth-alert-success">
                  <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  <span>{notice}</span>
                </div>
              )}

              {mode === 'signup' && (
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Full Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Alex Morgan"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    autoComplete="name"
                    required
                  />
                </div>
              )}

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Email</label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="name@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label className="form-label" style={{ marginBottom: 0 }}>Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      className="forgot-link"
                      onClick={() => { setMode('forgot'); setForgotStep('email'); setError(''); setNotice(''); setPassword('') }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="password-wrapper">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    className="form-input"
                    placeholder={mode === 'signup' ? 'Minimum 6 characters' : '••••••••'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    style={{ paddingRight: 40 }}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPwd(v => !v)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                  >
                    {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary login-btn"
                disabled={loading}
              >
                {loading ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                    {mode === 'login' ? 'SIGNING IN...' : 'CREATING ACCOUNT...'}
                  </span>
                ) : (mode === 'login' ? 'SIGN IN' : 'CREATE ACCOUNT')}
              </button>
            </form>
          </>
        )}

        <div className="login-request-box">
          <span className="login-request-label">Need help?</span>
          <a
            href={supportUrl}
            className="login-request-link"
          >
            <Mail size={14} />
            Contact Support
          </a>
        </div>

        <div className="login-status">
          <div>🔒 ENCRYPTED CLOUD WORKSPACE</div>
          <div style={{ marginTop: 4 }}>256-BIT TLS PROTECTED ACCESS</div>
        </div>
      </div>
    </div>
  )
}
