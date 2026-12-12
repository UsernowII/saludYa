import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3001/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor — attach Authorization Bearer token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor — unwrap data or handle 401
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const token = localStorage.getItem('token')
    if (error.response?.status === 401 && error.config?.url !== '/auth/login' &&
        token && error.config?.headers?.Authorization === `Bearer ${token}`) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.dispatchEvent(new Event('saludya:session-ended'))
    }
    return Promise.reject(error)
  }
)

export default api
