import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startPwa } from './lib/pwa'
import { startAnalytics } from './lib/analytics'
import App from './App'
import { AppErrorBoundary, reloadOnce } from './components/AppErrorBoundary'
import './styles/app.css'
import './styles/mk.css'
import './styles/loader.css'

startPwa()
startAnalytics()
// A stale page file after a deploy: fetch the new version instead of a blank screen.
window.addEventListener('vite:preloadError', (e) => { if (reloadOnce()) e.preventDefault() })
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)
