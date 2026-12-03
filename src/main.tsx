import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './app/App'
import { registerApp } from './appUpdate'
import ErrorBoundary from './components/ErrorBoundary'
import { moveLegacyStorage } from './db/legacyStorage'
import './styles.css'

moveLegacyStorage()
if (import.meta.env.PROD) void registerApp(`${import.meta.env.BASE_URL}sw.js`)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
