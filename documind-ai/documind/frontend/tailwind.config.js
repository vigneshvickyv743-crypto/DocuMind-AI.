/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F4F6F5',
        rule: '#DDE3E1',
        ink: { DEFAULT: '#12202A', soft: '#43525C', mute: '#74838D' },
        deep: { DEFAULT: '#0E3B43', 900: '#0A2B31', 700: '#11464F', 600: '#17606B', 500: '#1E7885', 100: '#D9EAEC', 50: '#EDF5F5' },
        mark: { DEFAULT: '#FFD54A', soft: '#FFF2BD' },
      },
      fontFamily: {
        sans: ['"Schibsted Grotesk"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
      },
      keyframes: {
        rise: { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        sweep: { from: { backgroundSize: '0% 100%' }, to: { backgroundSize: '100% 100%' } },
      },
      animation: { rise: 'rise .25s ease-out both' },
    },
  },
  plugins: [],
};
