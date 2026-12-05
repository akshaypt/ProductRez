import { BookOpenText, Briefcase, Gauge, Lightning, NotePencil, SidebarSimple, UserCircle, type IconWeight } from '@phosphor-icons/react'

// Navigation icons. Each has an outline and a filled version: tab bars fill the selected tab (Material 3, iOS),
// the desktop sidebar stays outlined and marks the current page with a background.
const MAP = { score: Gauge, builder: NotePencil, jobs: Briefcase, library: BookOpenText, account: UserCircle, upgrade: Lightning, sidebar: SidebarSimple } as const
export type NavIconName = keyof typeof MAP

export function NavIcon({ name, size = 22, weight = 'regular' }: { name: NavIconName; size?: number; weight?: IconWeight }) {
  const C = MAP[name]
  return <C size={size} weight={weight} aria-hidden="true" />
}
