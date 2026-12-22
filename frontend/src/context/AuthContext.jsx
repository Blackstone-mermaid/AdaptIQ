import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { authAPI } from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('token')
    if (!token) return null
    try {
      const res = await authAPI.me()
      setUser(res.data)
      localStorage.setItem('user', JSON.stringify(res.data))
      return res.data
    } catch {
      return null
    }
  }, [])

  useEffect(() => {
    const token = localStorage.getItem('token')
    const saved = localStorage.getItem('user')
    if (token && saved) {
      try { setUser(JSON.parse(saved)) } catch {}
      refreshUser().finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [refreshUser])

  const login = async (email, password) => {
    const res = await authAPI.login({ email, password })
    localStorage.setItem('token', res.data.access_token)
    localStorage.setItem('user', JSON.stringify(res.data.user))
    setUser(res.data.user); return res.data.user
  }
  const register = async (username, email, password, confirm_password) => {
    const res = await authAPI.register({ username, email, password, confirm_password })
    localStorage.setItem('token', res.data.access_token)
    localStorage.setItem('user', JSON.stringify(res.data.user))
    setUser(res.data.user); return res.data.user
  }
  const logout = () => {
    localStorage.removeItem('token'); localStorage.removeItem('user'); setUser(null)
  }
  const updateUser = useCallback((data) => {
    setUser(prev => {
      const updated = { ...(prev || {}), ...data }
      localStorage.setItem('user', JSON.stringify(updated))
      return updated
    })
  }, [])

  const syncSubjects = useCallback(async (subjects) => {
    const res = await authAPI.updateSubjects({ subjects })
    setUser(res.data)
    localStorage.setItem('user', JSON.stringify(res.data))
    return res.data
  }, [])

  return (
    <AuthContext.Provider value={{ user, login, register, logout, loading, updateUser, refreshUser, syncSubjects }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
