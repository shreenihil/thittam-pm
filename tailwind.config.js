/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: {
          DEFAULT: '#0b0c0e',
          subtle: '#0f1013',
          elevated: '#14161a',
        },
        sidebar: {
          DEFAULT: '#0c0d0f',
          border: 'rgba(255, 255, 255, 0.06)',
          hover: 'rgba(255, 255, 255, 0.04)',
          active: 'rgba(94, 106, 210, 0.12)',
        },
        card: {
          DEFAULT: '#101114',
          subtle: '#14161b',
          elevated: '#181a20',
          border: 'rgba(255, 255, 255, 0.08)',
          hoverBorder: 'rgba(255, 255, 255, 0.16)',
        },
        cardBorder: 'rgba(255, 255, 255, 0.07)',
        accent: {
          DEFAULT: 'var(--action-primary)',
          hover: 'var(--action-primary-hover)',
          active: 'var(--p-teal-700)',
          light: 'oklch(0.62 0.12 185 / 0.14)',
        },
        linear: {
          title: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
          border: 'var(--border-hairline)',
        },
      },
      fontFamily: {
        sans: ['Avenir Next', 'Segoe UI', 'Noto Sans', 'Liberation Sans', 'sans-serif'],
        mono: ['SFMono-Regular', 'Cascadia Mono', 'Noto Sans Mono', 'Liberation Mono', 'monospace'],
      },
      boxShadow: {
        'glow-accent': 'none',
        'glow-emerald': 'none',
        'glow-rose': 'none',
        'glow-amber': 'none',
        'card-elevated': 'var(--elevation-2)',
        'glass': 'var(--elevation-1)',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'fade-in-up': 'fadeInUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'scale-in': 'scaleIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'shimmer': 'shimmer 2s infinite linear',
        'pulse-subtle': 'pulseSubtle 3s infinite ease-in-out',
        'float': 'float 4s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        pulseSubtle: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
      },
    },
  },
  plugins: [],
};
