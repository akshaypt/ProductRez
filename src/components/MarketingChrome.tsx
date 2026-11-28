import { AuthModal } from './AuthModal'
import { RzFooter, RzNav } from './mk/Sections'
import { useEffect } from 'react'
import { useSmoothScroll } from '../lib/motion'

export const MkNav = RzNav
export const MkFooter = RzFooter

export function LegalPage({ children, title }: { children: React.ReactNode; title: string }) {
  useSmoothScroll(true)
  useEffect(() => { document.title = `${title} | ProductRez`; return () => { document.title = 'ProductRez: the PM resume scorer, writer, jobs and learning' } }, [title])
  return (
    <div className="rz">
      <RzNav />
      <section className="rz-sec dark" style={{ borderTop: 0 }}>
        <div className="rz-frame"><main className="rz-pad prose" style={{ margin: '0 auto' }}>{children}</main></div>
      </section>
      <RzFooter />
      <AuthModal />
    </div>
  )
}
