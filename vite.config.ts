import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  base: './', // Pour GitHub Pages (chemins relatifs)
  
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },

build: {
  outDir: 'dist',
  assetsDir: 'assets',
  sourcemap: false,
  minify: 'esbuild', // ✅ Changé de 'terser' à 'esbuild' (déjà inclus dans Vite)
  
  // esbuild options (plus léger que terserOptions)
  esbuild: {
    drop: ['console', 'debugger'], // ✅ Supprime console.log et debugger en prod
  },
  
  rollupOptions: {
    input: {
      main: resolve(__dirname, 'index.html'),
      africa: resolve(__dirname, 'africa.html'),
      services: resolve(__dirname, 'services.html'),
      b2b: resolve(__dirname, 'b2b.html'),
      client: resolve(__dirname, 'client.html'),
      commande: resolve(__dirname, 'commande.html'),
      mobileMoney: resolve(__dirname, 'mobile-money.html'),
      paypal: resolve(__dirname, 'paypal.html'),
      virement: resolve(__dirname, 'virement.html'),
      admin: resolve(__dirname, 'admin.html'),
      baume: resolve(__dirname, 'baume.html'),
      baumes: resolve(__dirname, 'baumes.html'),
    },
    output: {
      entryFileNames: 'assets/[name]-[hash].js',
      chunkFileNames: 'assets/[name]-[hash].js',
      assetFileNames: 'assets/[name]-[hash].[ext]',
    },
  },
},

  server: {
    port: 5173,
    open: true, // Ouvrir le navigateur automatiquement en dev
    host: true, // Accessible sur le réseau local
  },

  plugins: [
    {
      name: 'commande-route',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/commande' || req.url?.startsWith('/commande?')) {
            req.url = req.url.replace('/commande', '/commande.html');
          }
          if (req.url === '/baumes' || req.url?.startsWith('/baumes?')) {
            req.url = req.url.replace('/baumes', '/baumes.html');
          }
          if (req.url === '/baume' || req.url?.startsWith('/baume?')) {
            req.url = req.url.replace('/baume', '/baumes.html');
          }
          next();
        });
      },
    },
  ],

  preview: {
    port: 4173,
    open: true,
  },

  // Optimisation des dépendances
  optimizeDeps: {
    include: [], // Ajouter si tu utilises des libs externes
  },
});