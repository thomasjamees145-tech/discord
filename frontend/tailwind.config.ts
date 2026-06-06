import type { Config } from 'tailwindcss'
const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: '#080b14', surface: '#111827', surface2: '#1a2235',
        accent: '#818cf8', accent2: '#a78bfa',
        green: '#34d399', red: '#f87171', yellow: '#fbbf24',
      },
      fontFamily: {
        syne: ['Syne','sans-serif'],
        sans: ['DM Sans','sans-serif'],
      },
    },
  },
  plugins: [],
}
export default config
