import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { LogoMark } from './Logo'
import { store } from '../lib/util'
import { track } from '../lib/analytics'

// one listener for the whole app, however many components use useInstall
let installListen = false
function listenInstalled() {
  if (installListen) return
  installListen = true
  window.addEventListener('appinstalled', () => track('app_installed'))
}

interface BIPEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Steps for installing the app by hand, for browsers that do not show an install button of their own. */
export function installSteps(): { browser: string; steps: string[] } {
  const ua = navigator.userAgent
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  if (ios) return { browser: 'Safari on iPhone or iPad', steps: ['Tap the Share button at the bottom of the screen.', 'Scroll down and choose “Add to Home Screen”.', 'Tap Add.'] }
  if (/firefox/i.test(ua) && !/android/i.test(ua)) return { browser: 'Firefox on a computer', steps: ['Firefox on a computer cannot install web apps.', 'Open ProductRez in Chrome or Edge to install it.'] }
  if (/android/i.test(ua)) return { browser: 'your Android browser', steps: ['Open the ⋮ menu at the top right.', 'Tap “Install app” (or “Add to Home screen”).', 'Tap Install.'] }
  if (/edg\//i.test(ua)) return { browser: 'Microsoft Edge', steps: ['Open the … menu at the top right.', 'Choose Apps, then “Install this site as an app”.', 'Click Install.'] }
  if (/safari/i.test(ua) && !/chrome|chromium/i.test(ua)) return { browser: 'Safari on a Mac', steps: ['Open the File menu.', 'Choose “Add to Dock”.'] }
  return { browser: 'Chrome', steps: ['Click the install icon at the right end of the address bar.', 'Or open the ⋮ menu, choose “Cast, save and share”, then “Install ProductRez”.', 'Click Install.'] }
}

export function useInstall() {
  const [evt, setEvt] = useState<BIPEvent | null>(null)
  const [installed, setInstalled] = useState(window.matchMedia('(display-mode: standalone)').matches)
  useEffect(() => {
    listenInstalled()
    const h = (e: Event) => {
      e.preventDefault()
      setEvt(e as BIPEvent)
    }
    const done = () => setInstalled(true)
    window.addEventListener('beforeinstallprompt', h)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('beforeinstallprompt', h)
      window.removeEventListener('appinstalled', done)
    }
  }, [])
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !installed
  return {
    canInstall: !!evt && !installed,
    ios,
    installed,
    install: async (source = 'unknown') => {
      if (!evt) return
      await evt.prompt()
      const choice = await evt.userChoice
      track('app_install_prompted', { source, outcome: choice?.outcome ?? 'unknown' })
      setEvt(null)
    },
  }
}

export function InstallPrompt() {
  const { canInstall, install } = useInstall()
  const [hidden, setHidden] = useState(() => store.get('pr.install.dismissed', 0) > Date.now() - 14 * 86400000)
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 20000)
    return () => clearTimeout(t)
  }, [])
  if (!canInstall || hidden || !show) return null
  return (
    <div className="card install" role="dialog" aria-label="Install ProductRez">
      <LogoMark size={40} />
      <div style={{ flex: 1 }}>
        <b>Install ProductRez</b>
        <div className="muted" style={{ fontSize: '0.85rem' }}>Faster, full-screen, works offline.</div>
      </div>
      <button className="btn sm" onClick={() => void install('banner')}>
        Install
      </button>
      <button
        className="x"
        style={{ position: 'static', width: 30, height: 30 }}
        aria-label="Dismiss"
        onClick={() => {
          store.set('pr.install.dismissed', Date.now())
          setHidden(true)
        }}
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  )
}
