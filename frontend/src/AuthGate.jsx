
import { createContext, useContext, useEffect, useState } from 'react'
import axios from 'axios'

const AuthContext = createContext(null)

const API = import.meta.env.VITE_API_URL || 'http://localhost:8080'

export function useAuth() {
    return useContext(AuthContext)
}

export default function AuthGate({ children }) {
    const [token, setToken] = useState(
        () => sessionStorage.getItem('trustgraph_token')
    )

    const [user, setUser] = useState(() => {
        try {
            return JSON.parse(sessionStorage.getItem('trustgraph_user'))
        } catch {
            return null
        }
    })

    const [isRegister, setIsRegister] = useState(false)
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
            setError('Your session has expired. Please log in again.')
        }

        window.addEventListener('trustgraph:unauthorized', handleUnauthorized)

        return () => {
            window.removeEventListener(
                'trustgraph:unauthorized',
                handleUnauthorized
            )
        }
    }, [])

    const logout = () => {
        sessionStorage.removeItem('trustgraph_token')
        sessionStorage.removeItem('trustgraph_user')
        setToken(null)
        setUser(null)
        setPassword('')
        setError('')
    }

    const handleSubmit = async (event) => {
        event.preventDefault()
        setError('')
        setLoading(true)

        try {
            const endpoint = isRegister
                ? '/api/auth/register'
                : '/api/auth/login'

            const payload = isRegister
                ? { name, email, password }
                : { email, password }

            const response = await axios.post(`${API}${endpoint}`, payload, {
                headers: { 'Content-Type': 'application/json' },
            })

            const data = response.data

            sessionStorage.setItem('trustgraph_token', data.token)

            const account = {
                id: data.userId,
                name: data.name,
                email: data.email,
            }

            sessionStorage.setItem('trustgraph_user', JSON.stringify(account))

            setToken(data.token)
            setUser(account)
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
                <div className="auth-brand">TrustGraph<span>.</span></div>

                <div className="tag">DOCUMENT TRUST PLATFORM</div>

                <h1>{isRegister ? 'Create your account' : 'Welcome back'}</h1>

                <p className="auth-description">
                    {isRegister
                        ? 'Create a secure workspace to manage and verify your documents.'
                        : 'Sign in to access your secure document workspace.'}
                </p>

                <form className="auth-form" onSubmit={handleSubmit}>
                    {isRegister && (
                        <label>
                            Full name
                            <input
                                type="text"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder="Enter your name"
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
                            minLength={8}
                            required
                        />
                    </label>

                    {error && <div className="auth-error">{error}</div>}

                    <button
                        className="auth-submit"
                        type="submit"
                        disabled={loading}
                    >
                        {loading
                            ? 'Please wait...'
                            : isRegister
                                ? 'Create account'
                                : 'Sign in'}
                    </button>
                </form>

                <div className="auth-switch">
                    {isRegister
                        ? 'Already have an account? '
                        : "Don't have an account? "}

                    <button
                        type="button"
                        onClick={() => {
                            setIsRegister(!isRegister)
                            setError('')
                        }}
                    >
                        {isRegister ? 'Sign in' : 'Create account'}
                    </button>
                </div>

                <p className="auth-footer">
                    Your documents remain isolated within your account.
                    Authentication is protected using encrypted password hashing
                    and token-based access control.
                </p>
            </div>
        </div>
    )
}
