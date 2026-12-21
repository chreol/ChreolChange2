# CHREOL EMPIRE — Change EUR ↔ CFA

Site vitrine et simulateur de transfert d'argent **Europe ↔ Afrique** (Grèce · Cameroun · 14 pays africains).
Taux affiché : **1 € = 650 FCFA** (envoi) · **660 FCFA = 1 €** (retrait) — commission **3 € par tranche de 100 €**.

## Stack

- **Vite 8** + **TypeScript 5** (vanilla, multi-pages)
- **Tailwind CSS 3** (design system custom dans `src/styles/main.css`)
- Canvas 2D / globe 3D (`src/components/HeroGlobe.ts`)
- PWA (manifest + service worker `sw.ts` → `public/sw.js`)
- Soumission de commande via Supabase + finalisation WhatsApp (`src/services/orderSubmission.ts`)

## Scripts

| Commande | Rôle |
|---|---|
| `npm install` | Installer les dépendances |
| `npm run dev` | Serveur de développement (port 5173) |
| `npm run typecheck` | Vérification TypeScript (`tsc --noEmit`) |
| `npm run build` | Génère le service worker puis construit `dist/` |
| `npm run preview` | Prévisualiser le build de production |
| `npm run build:sw` | Reconstruire uniquement `public/sw.js` |

## Pages

- `index.html` — Accueil : globe interactif, simulateur complet (Envoi/Retrait, budget total commission incluse, récapitulatif en direct), storytelling, FAQ
- `africa.html` — Transferts vers 14 pays africains (opérateurs, taux, formulaire guidé)
- `services.html` — Services & tarifs (change, flyers, CV, vols, B2B)
- `client.html` / `b2b.html` / `transaction.html` — Formulaires client, corporate et suivi de transaction
- `admin.html` — Espace d'administration (OTP par e-mail)

## Organisation

```
src/
  components/   Converter, Layout, ContactDialog, FloatingWhatsApp, HeroGlobe, SEOHead…
  pages/        Africa, Services, pages secondaires
  services/     calculator, whatsapp, phone (détection opérateur Cameroun), ussd, seo, orderSubmission…
  styles/       main.css (design system « Empire » : navy #050d1f + or + émeraude)
  utils/        background (fond premium partagé), pwa, format, dom
public/         manifest, icônes, robots.txt, sw.js
sw.ts           Service Worker (sources)
supabase/       Schéma / migrations
```

## Fonctionnalités clés

- **Simulateur temps réel** : saisie EUR (montant net ou budget total commission incluse) ou CFA XAF, synchronisation des 3 champs, détail sans/avec commission, Envoi et Retrait.
- **Détection automatique de l'opérateur camerounais** (`src/services/phone.ts`) :
  - MTN MoMo : `67`, `650–654`, `680–683`
  - Orange Money : `69`, `64`, `655–659`, `686–689`
  - Nexttel : `66`, `684–685` · Camtel : `62`, `24` (non pris en charge → message d'alerte)
- **Dialogue WhatsApp unique** (`ContactDialog`) : tout bouton de contact staff demande la requête de l'utilisateur, ajoute le contexte + le lien de la page, et bloque tout envoi vide.
- **Bandeau défilant** (taux, codes USSD, pays couverts) placé **au-dessus de la navbar** sur toutes les pages.
- **Footer** : Athènes (Tenedou 4), Cameroun — Yaoundé (Ekier, dernier poteau, bureau principal) & Douala (Vallée 3 Boutiques, Deido — annexe sur RDV) · WhatsApp `+237 697 657 734`.

## Déploiement

- Build : `npm run build` → dossier `dist/`
- Compatible **Vercel** et **GitHub Pages** (`base: './'` dans `vite.config.ts`)
- Le service worker est servi depuis `public/sw.js` (chemins relatifs, compatible sous-dossier)

## Notes / bonnes pratiques

- Les chiffres de preuve sociale affichés sur le site (note, nombre de transferts) doivent correspondre à des données réelles.
- Ne pas ajouter d'`aggregateRating` fictif en JSON-LD (règles Google).
- Les numéros WhatsApp publics sont centralisés dans `Layout.ts`, `ContactDialog` et `whatsapp.ts`.
