// eslint-disable-next-line no-unused-vars -- StrictMode is used in the render JSX.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
// eslint-disable-next-line no-unused-vars -- AuthProvider wraps the application JSX.
import { AuthProvider } from './auth/AuthContext'
import { API_BASE_URL } from './api/apiConfig'
import './index.css'
// eslint-disable-next-line no-unused-vars -- App is used in the render JSX.
import App from './App.jsx'

axios.defaults.baseURL = API_BASE_URL
axios.interceptors.request.use((config) => {
  config.baseURL = API_BASE_URL
  return config
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
