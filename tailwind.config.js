/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./africa.html",
    "./services.html",
    "./admin.html",
    "./src/**/*.{js,ts,jsx,tsx}",  // ✅ Important : inclure .ts !
  ],
  theme: {
    extend: {},
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
}