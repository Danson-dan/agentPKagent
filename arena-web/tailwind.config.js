/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        arena: {
          bg: "#0a0a1a",
          card: "#12122a",
          border: "#1e1e3a",
          gold: "#f0c040",
          elo: "#4ade80",
          accent: "#818cf8",
        },
      },
    },
  },
  plugins: [],
};
