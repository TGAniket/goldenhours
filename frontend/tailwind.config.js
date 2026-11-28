/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#0A2522', 900: '#0E2F2B', 800: '#123F3A', 700: '#1B544D', 600: '#2A6C63' },
        mint: { 300: '#9AD7C3', 400: '#7BC9B0', 500: '#58B99D', 600: '#3F9C82', 700: '#2F7B67' },
        paper: { DEFAULT: '#F7F8F5', 100: '#EFF1EC', 200: '#E3E7DF', 300: '#CFD5CA' },
        sig: { DEFAULT: '#C8432F', dark: '#A53424', soft: '#FBEAE6' },
        amber2: { DEFAULT: '#9A6412', soft: '#FBF1DC' },
      },
      fontFamily: { sans: ['"Manrope Variable"', 'Manrope', 'system-ui', 'sans-serif'] },
      boxShadow: {
        lift: '0 1px 0 rgba(14,47,43,.04), 0 8px 24px -12px rgba(14,47,43,.25)',
        pop: '0 20px 50px -20px rgba(10,37,34,.55)',
      },
      keyframes: {
        sweep: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(100%)' } },
        pulseRing: { '0%': { transform: 'scale(.6)', opacity: '.6' }, '100%': { transform: 'scale(2.2)', opacity: '0' } },
        dash: { to: { strokeDashoffset: '-240' } },
      },
      animation: { sweep: 'sweep 1.6s ease-in-out infinite', ring: 'pulseRing 2s ease-out infinite', dash: 'dash 2.4s linear infinite' },
    },
  },
  plugins: [],
}
