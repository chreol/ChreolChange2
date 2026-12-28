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
      monitoring: resolve(__dirname, 'monitoring.html'),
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
      name: 'home-admin-page-intro',
      transformIndexHtml: {
        order: 'pre',
        handler(html, ctx) {
          const file = `${ctx.filename || ''} ${ctx.path || ''}`.toLowerCase();
          const isHome = /(?:^|[\\/])index\.html(?:\s|$)/.test(file) || ctx.path === '/' || ctx.path === '/index.html';
          const isAdmin = file.includes('admin.html');
          if (!isHome && !isAdmin) return html;
          if (html.includes('id="chreol-page-intro"')) return html;
          const overlay = `
  <div id="chreol-page-intro" class="chreol-page-intro" role="status" aria-live="polite" aria-label="CHREOL EMPIRE TRANSFERT — Chargement de l’espace">
    <div class="chreol-page-intro__glow" aria-hidden="true"></div>
    <div class="chreol-page-intro__stage">
      <img class="chreol-page-intro__logo" alt="CHREOL EMPIRE" />
      <p class="chreol-page-intro__brand">CHREOL <span>EMPIRE</span></p>
      <p class="chreol-page-intro__message">CHREOL EMPIRE TRANSFERT — Chargement de l’espace</p>
      <p class="chreol-page-intro__count" data-intro-count>0%</p>
      <div class="chreol-page-intro__bar" aria-hidden="true"><span data-intro-bar></span></div>
      <p class="chreol-page-intro__hint">Chargement</p>
    </div>
  </div>`;
          const critical = `<style id="chreol-intro-critical">
html.chreol-intro-lock,html.chreol-intro-lock body{overflow:hidden!important}
.chreol-page-intro{position:fixed;inset:0;z-index:20000;display:flex;align-items:center;justify-content:center;background:#100e0b;color:#f3eee4;overflow:hidden}
.chreol-page-intro__stage{display:flex;flex-direction:column;align-items:center;gap:1.15rem;padding:1.5rem;text-align:center}
.chreol-page-intro__logo{width:min(42vw,10.5rem);height:min(42vw,10.5rem);object-fit:contain}
.chreol-page-intro__logo:not([src]),.chreol-page-intro__logo[src=""]{visibility:hidden}
.chreol-page-intro__brand{margin:0;font-size:1.05rem;font-weight:800;letter-spacing:.22em;text-transform:uppercase;color:#f3eee4}
.chreol-page-intro__brand span{color:#c4a46a}
.chreol-page-intro__message{margin:0;max-width:22rem;font-size:.86rem;font-weight:600;letter-spacing:.04em;line-height:1.45;color:#d8d0c2}
.chreol-page-intro__count{margin:.15rem 0 0;font-variant-numeric:tabular-nums;font-size:1.5rem;font-weight:800;letter-spacing:.16em;color:#c4a46a}
.chreol-page-intro__bar{width:min(14.5rem,58vw);height:2px;border-radius:999px;background:rgba(196,164,106,.18);overflow:hidden}
.chreol-page-intro__bar>span{display:block;height:100%;width:0;background:linear-gradient(90deg,#c4a46a,#f3eee4)}
.chreol-page-intro__hint{margin:0;font-size:.72rem;letter-spacing:.18em;text-transform:uppercase;color:#b5ad9f}
</style>`;
          const htmlTag = /<html([^>]*)>/i.exec(html);
          const withLock = htmlTag
            ? html.replace(/<html([^>]*)>/i, (_match, attrs: string) =>
                /\bclass\s*=/.test(attrs)
                  ? `<html${attrs.replace(/class=(["'])/i, 'class=$1chreol-intro-lock ')}>`
                  : `<html${attrs} class="chreol-intro-lock">`
              )
            : html;
          return withLock
            .replace('</head>', `${critical}</head>`)
            .replace(/<body([^>]*)>/i, `<body$1>${overlay}`);
        },
      },
    },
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