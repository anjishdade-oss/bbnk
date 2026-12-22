/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: {
          50: '#FAF8F5',
          100: '#F4F0E8',
          200: '#E8E2D6',
          300: '#D8D0C1',
        },
        navy: {
          950: '#0F1B2D',
          900: '#162842',
          800: '#1F3A5F',
          700: '#2A4D7A',
        },
        bank: {
          blue: '#0B5EA8',
          blueDark: '#084780',
          blueSoft: '#EEF5FC',
        },
        inst: {
          blue: '#0B5EA8',
          accent: '#1D63B8',
          muted: '#3B82F6',
          slate: '#334155',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['IBM Plex Mono', 'JetBrains Mono', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};
