import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: {
          900: '#0b1a2b',
          800: '#12263c',
          700: '#1d3752',
        },
        sky: {
          50: '#f0f9ff',
          100: '#e0f2fe',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(11,26,43,0.06), 0 12px 32px -16px rgba(11,26,43,0.22)',
      },
    },
  },
  plugins: [],
};

export default config;
