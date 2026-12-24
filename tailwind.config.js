/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./africa.html",
    "./services.html",
    "./client.html",
    "./commande.html",
    "./admin.html",
    "./b2b.html",
    "./mobile-money.html",
    "./paypal.html",
    "./virement.html",
    "./src/**/*.{js,ts,jsx,tsx}",  // ✅ Important : inclure .ts !
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#081229',
          blue: '#1e40af',
          gold: '#f59e0b',
        },
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
}