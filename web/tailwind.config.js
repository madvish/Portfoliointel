/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#090a0d",
          900: "#101218",
          850: "#151821",
          800: "#1b1f2a",
          700: "#262b38",
        },
        alabaster: {
          50: "#fdfcf9",
          100: "#f6f4ef",
          200: "#ebe6dc",
          300: "#ddd5c7",
        },
        champagne: {
          200: "#f0e1be",
          300: "#e2ca94",
          400: "#d4b472",
          500: "#c8a464",
          600: "#a88342",
          700: "#85642b",
        },
      },
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "sans-serif",
        ],
        serif: ['"Instrument Serif"', "Georgia", "Cambria", "serif"],
        mono: [
          '"JetBrains Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "Liberation Mono",
          "Courier New",
          "monospace",
        ],
      },
      boxShadow: {
        lux: "0 1px 0 0 rgba(255, 255, 255, 0.04) inset, 0 14px 36px -18px rgba(0, 0, 0, 0.72)",
        "lux-light": "0 1px 0 0 rgba(255, 255, 255, 0.9) inset, 0 10px 28px -16px rgba(28, 24, 18, 0.14)",
      },
    },
  },
  plugins: [],
};
