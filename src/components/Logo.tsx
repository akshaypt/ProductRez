import { useId } from 'react'

// The ProductRez logo, from the brand handover: an obsidian badge with a white P and an orange launch wedge, and the wordmark in Inter ExtraBold.
// The wordmark is drawn as outlines, so it looks the same whatever font the page loads. "Product" follows the surrounding text colour; "Rez" is the brand orange.
const WORD_PRODUCT = 'M43.13 28.50L46.58 28.50L46.58 23.96L48.99 23.96C52.33 23.96 54.39 21.98 54.39 18.98C54.39 16 52.37 13.95 49.09 13.95L43.13 13.95ZM46.58 21.23L46.58 16.74L48.36 16.74C49.98 16.74 50.82 17.61 50.82 18.98C50.82 20.33 49.98 21.23 48.37 21.23ZM55.76 28.50L59.17 28.50L59.17 22.54C59.17 21.23 60.10 20.36 61.36 20.36C61.77 20.36 62.38 20.42 62.70 20.53L62.70 17.56C62.42 17.49 62.06 17.45 61.74 17.45C60.54 17.45 59.58 18.14 59.19 19.57L59.07 19.57L59.07 17.58L55.76 17.58ZM68.83 28.71C72.24 28.71 74.31 26.44 74.31 23.08C74.31 19.71 72.24 17.45 68.83 17.45C65.41 17.45 63.34 19.71 63.34 23.08C63.34 26.44 65.41 28.71 68.83 28.71ZM68.83 26.10C67.52 26.10 66.82 24.88 66.82 23.06C66.82 21.23 67.52 20.05 68.83 20.05C70.14 20.05 70.84 21.23 70.84 23.06C70.84 24.88 70.14 26.10 68.83 26.10ZM79.70 28.66C81.36 28.66 82.33 27.72 82.76 26.73L82.88 26.73L82.88 28.50L86.24 28.50L86.24 13.95L82.84 13.95L82.84 19.46L82.76 19.46C82.35 18.47 81.42 17.45 79.67 17.45C77.37 17.45 75.32 19.22 75.32 23.05C75.32 26.75 77.26 28.66 79.70 28.66ZM80.86 26C79.54 26 78.83 24.83 78.83 23.05C78.83 21.27 79.54 20.11 80.86 20.11C82.16 20.11 82.92 21.24 82.92 23.05C82.92 24.84 82.15 26 80.86 26ZM91.88 28.64C93.64 28.64 94.72 27.66 95.30 26.14L95.35 28.50L98.55 28.50L98.55 17.58L95.15 17.58L95.15 23.81C95.15 25.08 94.39 25.83 93.28 25.83C92.17 25.83 91.50 25.10 91.50 23.87L91.50 17.58L88.10 17.58L88.10 24.54C88.10 27.01 89.59 28.64 91.88 28.64ZM105.47 28.71C108.28 28.71 110.17 27.19 110.51 24.75L107.36 24.24C107.16 25.42 106.51 26.10 105.51 26.10C104.20 26.10 103.46 24.94 103.46 23.06C103.46 21.18 104.20 20.05 105.51 20.05C106.51 20.05 107.14 20.71 107.35 21.85L110.50 21.32C110.16 18.95 108.25 17.45 105.47 17.45C102.05 17.45 99.98 19.71 99.98 23.08C99.98 26.44 102.05 28.71 105.47 28.71ZM117.79 17.58L115.83 17.58L115.83 14.98L112.42 14.98L112.42 17.58L110.98 17.58L110.98 20.11L112.42 20.11L112.42 25.46C112.42 27.54 113.64 28.66 115.96 28.66C116.60 28.66 117.32 28.59 118.09 28.37L117.65 25.89C117.46 25.94 116.93 26.01 116.70 26.01C116.08 26.01 115.83 25.74 115.83 25.16L115.83 20.11L117.79 20.11Z'
const WORD_REZ = 'M119.15 28.50L122.60 28.50L122.60 23.49L124.47 23.49L127.14 28.50L130.92 28.50L127.88 22.94C129.49 22.22 130.41 20.79 130.41 18.78C130.41 15.81 128.39 13.95 125.11 13.95L119.15 13.95ZM122.60 20.77L122.60 16.74L124.38 16.74C126.00 16.74 126.84 17.43 126.84 18.78C126.84 20.14 126.00 20.77 124.39 20.77ZM137.07 28.71C139.72 28.71 141.51 27.50 142.05 25.61L139.01 25.11C138.74 25.84 138.05 26.23 137.13 26.23C135.84 26.23 134.97 25.45 134.91 23.87L142.21 23.87L142.21 23.01C142.21 19.41 140.01 17.45 136.94 17.45C133.66 17.45 131.56 19.71 131.56 23.08C131.56 26.58 133.64 28.71 137.07 28.71ZM134.93 21.89C135.06 20.69 135.77 19.92 136.97 19.92C138.17 19.92 138.84 20.65 138.98 21.89ZM143.61 28.50L152.95 28.50L152.95 25.83L148.05 25.83L148.05 25.77L152.77 19.74L152.77 17.58L143.78 17.58L143.78 20.25L148.70 20.25L148.70 20.32L143.61 26.54Z'

/** The app icon: the badge with its border. Scales cleanly from 16 px. */
export function LogoMark({ size = 28 }: { size?: number }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}o`} x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#18181b" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>
        <linearGradient id={`${id}a`} x1="56" y1="70" x2="96" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF9233" />
          <stop offset="100%" stopColor="#E26D0B" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="34" fill={`url(#${id}o)`} />
      <rect x="1" y="1" width="126" height="126" rx="33" stroke="#27272a" strokeWidth="2" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M32 32C32 28.6863 34.6863 26 38 26H71C83.7025 26 94 36.2975 94 49C94 61.7025 83.7025 72 71 72H50V96C50 99.3137 47.3137 102 44 102H38C34.6863 102 32 99.3137 32 96V32ZM50 40H70C74.9706 40 79 44.0294 79 49C79 53.9706 74.9706 58 70 58H50V40Z"
        fill="#FFFFFF"
      />
      <path
        d="M57.5 76C56.3 76 55.6 77.3 56.3 78.3L72.6 100.3C73.3 101.4 74.6 102 75.9 102H92.8C94.9 102 96.1 99.6 94.9 97.9L78.4 77.5C77.6 76.5 76.5 76 75.2 76H57.5Z"
        fill={`url(#${id}a)`}
      />
    </svg>
  )
}

/** The wordmark alone. `size` is the height of the mark it sits beside, so the two scale together. */
export function Wordmark({ size = 28 }: { size?: number }) {
  const h = size * 0.8
  return (
    <svg className="logo-word" height={h} width={(h * 112) / 24} viewBox="42 9.25 112 24" aria-hidden="true" focusable="false" style={{ display: 'block', flex: 'none' }}>
      <path d={WORD_PRODUCT} fill="currentColor" />
      <path d={WORD_REZ} fill="#fc8019" />
    </svg>
  )
}

/** Mark and wordmark side by side. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: size / 3, lineHeight: 0 }} role="img" aria-label="ProductRez">
      <LogoMark size={size} />
      <Wordmark size={size} />
    </span>
  )
}
