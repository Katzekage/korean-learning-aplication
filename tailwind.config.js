/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        'pitch': 'rgb(var(--pitch-rgb) / <alpha-value>)',
        'card': 'rgb(var(--card-rgb) / <alpha-value>)',
        'text': 'rgb(var(--text-rgb) / <alpha-value>)',
        'accent': 'rgb(var(--accent-rgb) / <alpha-value>)',
      },
      fontFamily: {
        'ko': ['Noto Sans KR', 'Pretendard', 'sans-serif'],
      },
      fontSize: {
        'korean-lg': '64px',
        'korean-md': '48px',
      },
    },
  },
  plugins: [],
};
