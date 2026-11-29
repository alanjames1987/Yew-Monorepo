/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}"],
  theme: {
    extend: {
      // The app's fonts (frontend/src/app.css): the system UI font, so the
      // website, docs and app all look the same. `display` is kept as an
      // alias so existing font-display classes still work.
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
          '"Apple Color Emoji"',
          '"Segoe UI Emoji"',
          '"Segoe UI Symbol"',
          '"Noto Color Emoji"',
        ],
        display: [
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
          '"Apple Color Emoji"',
          '"Segoe UI Emoji"',
          '"Segoe UI Symbol"',
          '"Noto Color Emoji"',
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          '"Liberation Mono"',
          '"Courier New"',
          "monospace",
        ],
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
      // Markdown (the blog) is styled by the typography plugin's `prose`
      // classes, which have their own palette. Match the hand-written pages:
      // body text zinc-600 / zinc-400 in dark mode, links brand-600 /
      // brand-500. Everything else uses the zinc palette, so these sit on
      // the `zinc` modifier (prose-zinc) - on DEFAULT, prose-zinc would
      // override them.
      typography: ({ theme }) => ({
        zinc: {
          css: {
            "--tw-prose-body": theme("colors.zinc.600"),
            "--tw-prose-links": theme("colors.brand.600"),
            "--tw-prose-invert-body": theme("colors.zinc.400"),
            "--tw-prose-invert-links": theme("colors.brand.500"),
          },
        },
      }),
    },
  },
  plugins: [require("@tailwindcss/typography")],
};
