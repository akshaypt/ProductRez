// The report screens (what a resume check opens on) load on their own instead of with every public page. A check plays for
// several seconds before the report opens, so useLanding starts loading them as the check starts; Landing.tsx draws them.
export const loadReportDesktop = () => import('./LandingDesktop')
export const loadReportMobile = () => import('./LandingMobile')

/** Starts loading the report screen for this screen size (the same breakpoint as Landing.tsx). Safe to call more than once. */
export function preloadReport(): void {
  void (window.matchMedia('(max-width: 720px)').matches ? loadReportMobile() : loadReportDesktop()).catch(() => { /* the page loads it again when it opens */ })
}
