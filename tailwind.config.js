import defaultTheme from 'tailwindcss/defaultTheme';

// Royal Indigo theme. `blue` points at the same palette so the whole app uses one brand colour.
const royalIndigo = {
  50: '#eef2ff',
  100: '#e0e7ff',
  200: '#c7d2fe',
  300: '#a5b4fc',
  400: '#818cf8',
  500: '#6366f1',
  600: '#4f46e5',
  700: '#4338ca',
  800: '#3730a3',
  900: '#312e81',
  950: '#1e1b4b',
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        indigo: royalIndigo,
        blue: royalIndigo,
        brand: {
          ink: '#0f172a',
          page: '#f5f6fb',
          accent: '#c2410c',
        },
      },
      fontFamily: {
        sans: ['Inter', ...defaultTheme.fontFamily.sans],
      },
    },
  },
  plugins: [],
};
