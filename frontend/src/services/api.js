import axios from 'axios'

// Use proxy in development, direct URL (with /api) or /api proxy in production
const isDev = import.meta.env.DEV
const rawApiUrl = import.meta.env.VITE_API_URL?.replace(/\/+$/, '')
const API_URL = isDev
  ? '/api'
  : rawApiUrl
    ? (rawApiUrl.endsWith('/api') ? rawApiUrl : `${rawApiUrl}/api`)
    : '/api'
const api = axios.create({ baseURL: API_URL })

api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('token')
  if (token) cfg.headers.Authorization = `Bearer ${token}`
  return cfg
})
api.interceptors.response.use(r => r, err => {
  if (err.response?.status === 401) {
    localStorage.removeItem('token'); localStorage.removeItem('user')
    window.location.href = '/login'
  }
  return Promise.reject(err)
})

export const authAPI = {
  register: d => api.post('/auth/register', d),
  login: d => api.post('/auth/login', d),
  me: () => api.get('/auth/me'),
  completeOnboarding: d => api.post('/auth/onboarding', d),
  updateSubjects: d => api.put('/auth/subjects', d),
  getSubjects: () => api.get('/auth/subjects'),
  updatePreferences: d => api.put('/auth/preferences', d),
}
export const quizAPI = {
  submit: d => api.post('/quiz/submit', d),
  getLearningProgress: () => api.get('/quiz/learning-progress'),
}
export const analyticsAPI = {
  getSummary: () => api.get('/analytics/summary'),
  getHeatmap: () => api.get('/analytics/heatmap'),
  getMastery: () => api.get('/analytics/mastery'),
  getResponseTimes: () => api.get('/analytics/response-times'),
}
export const masteryAPI = {
  getAll: () => api.get('/mastery/'),
  getSkills: () => api.get('/mastery/skills'),
}
export const recommendationsAPI = {
  getAll: () => api.get('/recommendations/'),
  act: (id, status, subsequent_activity = {}) => api.post(`/recommendations/${id}/action`, { status, subsequent_activity }),
}
export const revisionsAPI = {
  getAll: () => api.get('/revisions/'),
  complete: (id, d) => api.post(`/revisions/${id}/complete`, d),
}
export const phi3API = {
  getStatus: () => api.get('/phi3/status'),
  validateSubject: d => api.post('/phi3/validate-subject', d),
  generate: d => api.post('/phi3/generate', d),
}
export const roomsAPI = {
  list: () => api.get('/rooms'),
  create: d => api.post('/rooms', d),
  get: id => api.get(`/rooms/${id}`),
  remove: id => api.delete(`/rooms/${id}`),
  createTopic: (roomId, d) => api.post(`/rooms/${roomId}/topics`, d),
}
export const topicsAPI = {
  get: id => api.get(`/topics/${id}`),
  remove: id => api.delete(`/topics/${id}`),
  upload: (id, file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post(`/topics/${id}/resources`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  uploadBatch: (id, files) => {
    const fd = new FormData()
    files.forEach(f => fd.append('files', f))
    return api.post(`/topics/${id}/resources/batch`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  deleteResource: (id, rid) => api.delete(`/topics/${id}/resources/${rid}`),
  generateNotes: id => api.post(`/topics/${id}/generate-notes`),
  modifyNotes: (id, instruction) => api.post(`/topics/${id}/notes/modify`, { instruction }),
  saveNotes: id => api.post(`/topics/${id}/notes/save`),
  noteVersions: id => api.get(`/topics/${id}/notes/versions`),
  restoreNotes: (id, v) => api.post(`/topics/${id}/notes/restore/${v}`),
  createAssessment: (id, d) => api.post(`/topics/${id}/assessments`, d),
  submitAssessment: (id, d) => api.post(`/topics/${id}/assessments/submit`, d),
  attempts: (id, limit = 20) => api.get(`/topics/${id}/attempts`, { params: { limit } }),
  attempt: (id, aid) => api.get(`/topics/${id}/attempts/${aid}`),
  logEvent: (id, d) => api.post(`/topics/${id}/events`, d),
  events: (id, limit = 50) => api.get(`/topics/${id}/events`, { params: { limit } }),
  revisionPlan: id => api.get(`/topics/${id}/revision-plan`),
}
export const tutorAPI = {
  history: id => api.get(`/topics/${id}/tutor/history`),
  chat: (id, d) => api.post(`/topics/${id}/tutor/chat`, d),
  clear: id => api.delete(`/topics/${id}/tutor/history`),
}
export const learningAPI = {
  analytics: () => api.get('/analytics/learning'),
}
export default api
