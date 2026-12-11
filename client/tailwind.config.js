/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        studio: {
          paper: '#202722',
          sidebar: '#252e28',
          header: '#29322b',
          panel: '#303a32',
          card: '#2d372f',
          elevated: '#303a32',
          border: '#454f46',
          borderLight: '#4f5549',
          ink: '#F5F4EF',
          muted: '#c1c8bf',
          terracotta: '#65765A',
          terracottaHover: '#52644a',
          terracottaLight: '#d6ab98',
          sage: '#94a789',
          sageDark: '#34402e',
          sageBorder: '#4b5940',
        }
      },
      fontFamily: {
        sans: ['IBM Plex Sans', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace']
      }
    },
  },
  plugins: [],
}
