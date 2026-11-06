/** @type {import('tailwindcss').Config} */
const defaultTheme = require("tailwindcss/defaultTheme");
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Bricolage Grotesque Variable",
          "Inter Variable",
          "Inter",
          ...defaultTheme.fontFamily.sans,
        ],
        display: ["Fraunces Variable", "Fraunces", "serif"],
      },
      colors: {
        // Forest: primary brand color - a real pine green, not SaaS neon
        forest: {
          50: "#f0f5f1",
          100: "#dce8df",
          200: "#b9d1c0",
          300: "#8fb699",
          400: "#5f9470",
          500: "#3f7753",
          600: "#2e5f3f",
          700: "#254d33",
          800: "#1d3d28",
          900: "#14291b",
          950: "#0b1710",
        },
        // Bark: neutral/secondary, replaces flat black
        bark: {
          50: "#f7f3ef",
          100: "#ece2d7",
          200: "#d8c2a9",
          300: "#bb9972",
          400: "#9a7850",
          500: "#7c5e3d",
          600: "#5f4830",
          700: "#4a3826",
          800: "#3a2c1f",
          900: "#261d14",
        },
        // Gold: bloom / highlight accent
        gold: {
          50: "#fdf8ec",
          100: "#faeec9",
          200: "#f3da8e",
          300: "#eac35a",
          400: "#dcaa3c",
          500: "#c08f2c",
          600: "#996f21",
          700: "#76561c",
          800: "#5c441b",
          900: "#4a3819",
        },
        // Parchment: warm background, replaces clinical white
        parchment: {
          DEFAULT: "#faf6ee",
          dark: "#f3ecdd",
        },
        // Night: dark-mode "night forest" surface, replaces default slate
        night: {
          bg: "#0d1a14",
          surface: "#16271f",
          surface2: "#1e3328",
        },
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
