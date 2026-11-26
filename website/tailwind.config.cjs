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
        // Brand green, the same values as the app's primary color. See
        // branding/colors.md for every color and where it's used.
        // Light mode primary is brand-600, dark mode primary is brand-500.
        // Neutrals use Tailwind's built-in zinc and stone scales, which are
        // what the app's grays and dark surfaces are.
        brand: {
          50: "#f0fdf4",
          100: "#dcfce7",
          200: "#bbf7d0",
          300: "#86efac",
          400: "#4ade80",
          500: "#22c55e",
          600: "#16a34a",
          700: "#15803d",
          800: "#166534",
          900: "#14532d",
          950: "#052e16",
        },
      },
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
