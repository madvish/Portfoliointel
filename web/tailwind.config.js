/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        neoblack: {
          950: "#0d0d0d",
          900: "#16161b",
          850: "#1e1e26",
          800: "#282832",
          700: "#393947",
        },
        chalk: {
          50: "#ffffff",
          100: "#f4f3ee",
          200: "#e6e4dc",
          300: "#d2cfc4",
        },
        neopop: {
          200: "#dbe6ff",
          300: "#8cb0ff",
          400: "#5989ff",
          500: "#2962ff",
          600: "#1c4ee0",
          700: "#133ab3",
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
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', "sans-serif"],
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
        neo: "4px 4px 0px #000000",
        "neo-sm": "2px 2px 0px #000000",
        "neo-light": "4px 4px 0px #111111",
        "neo-light-sm": "2px 2px 0px #111111",
      },
    },
  },
  plugins: [],
};
