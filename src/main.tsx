import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startPwa } from './lib/pwa'
import { startAnalytics } from './lib/analytics'
import App from './App'
import './styles/app.css'
import './styles/mk.css'

startPwa()
startAnalytics()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
