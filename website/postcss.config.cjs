// Tailwind 3 through PostCSS. The @astrojs/tailwind integration did this
// before, but it doesn't support Astro 6+; this keeps tailwind.config.cjs
// and every class exactly as they were.
module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
