
import { createContext, useContext, useEffect, useState } from 'react'
import axios from 'axios'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8080'

const AuthContext = createContext(null)

export function useAuth() {
  return useContext(AuthContext)
}

function getSavedUser() {
  try {
    return JSON.parse(sessionStorage.getItem('trustgraph_user') || 'null')
  } catch {
    return null
  }
}

function AuthGate({ children }) {
  const [token, setToken] = useState(
    () => sessionStorage.getItem('trustgraph_token')
  )
  const [user, setUser] = useState(getSavedUser)
  const [isRegistering, setIsRegistering] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const handleUnauthorized = () => {
      sessionStorage.removeItem('trustgraph_token')
      sessionStorage.removeItem('trustgraph_user')
      setToken(null)
      setUser(null)
      setPassword('')
      setError('Your session has expired. Please sign in again.')
    }

    window.addEventListener('trustgraph:unauthorized', handleUnauthorized)

    return () => {
      window.removeEventListener('trustgraph:unauthorized', handleUnauthorized)
    }
  }, [])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      const endpoint = isRegistering
        ? '/api/auth/register'
        : '/api/auth/login'

      const payload = isRegistering
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password }

      const response = await axios.post(`${API}${endpoint}`, payload, {
        timeout: 30000,
      })

      const authData = response.data

      sessionStorage.setItem('trustgraph_token', authData.token)

      const userData = {
        userId: authData.userId,
        name: authData.name,
        email: authData.email,
      }

      sessionStorage.setItem('trustgraph_user', JSON.stringify(userData))

      setUser(userData)
      setToken(authData.token)
      setPassword('')
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.response?.data?.error ||
        'Authentication failed. Please check your details and try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  const logout = () => {
    sessionStorage.removeItem('trustgraph_token')
    sessionStorage.removeItem('trustgraph_user')
    setToken(null)
    setUser(null)
    setPassword('')
    setError('')
  }

  if (token && user) {
    return (
      <AuthContext.Provider value={{ user, logout }}>
        {children}
      </AuthContext.Provider>
    )
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          TrustGraph<span className="logo-dot">.</span>
        </div>

        <p className="tag">DOCUMENT INTEGRITY PLATFORM</p>

        <h1>{isRegistering ? 'Create your account' : 'Welcome back'}</h1>

        <p className="auth-description">
          {isRegistering
            ? 'Create an account to securely manage and verify your documents.'
            : 'Sign in to access your secure document workspace.'}
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          {isRegistering && (
            <label>
              Full name
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Enter your name"
                autoComplete="name"
                required
              />
            </label>
          )}

          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete={isRegistering ? 'new-password' : 'current-password'}
              minLength={isRegistering ? 8 : undefined}
              required
            />
          </label>

          {error && <div className="auth-error">{error}</div>}

          <button className="auth-submit" type="submit" disabled={loading}>
            {loading
              ? 'Please wait...'
              : isRegistering
                ? 'Create account'
                : 'Sign in'}
          </button>
        </form>

        <p className="auth-switch">
          {isRegistering
            ? 'Already have an account?'
            : "Don't have an account?"}{' '}
          <button
            type="button"
            onClick={() => {
              setIsRegistering(!isRegistering)
              setError('')
              setPassword('')
            }}
          >
            {isRegistering ? 'Sign in' : 'Create account'}
          </button>
        </p>

        <p className="auth-footer">
          Your documents are accessible only through your authenticated account.
        </p>
      </div>
    </div>
  )
}

export default AuthGate
