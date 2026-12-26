// src/services/seo.ts
import { getSendRate } from '@/services/dailyRates';

export interface SEOConfig {
  title: string;
  description: string;
  keywords: string[];
  canonical?: string;
  image?: string;
  type?: 'website' | 'article' | 'product';
}

export const SEOService = {
  defaults: {
    title: 'CHREOL EMPIRE — L\'euro part d\'ici. Le CFA arrive là-bas.',
    description: 'Change EUR/FCFA depuis Athènes. 1 € = 650 FCFA, commission 3 € / 100 €. Réception Mobile Money dès 5 minutes. Équipe 7j/7, de 8h à 22h. Grèce, Yaoundé, Douala.',
    keywords: ['change eur cfa', 'change eur fcfa', 'transfert argent afrique', 'mobile money', 'MTN MoMo', 'orange money', 'taux de change', 'envoi argent cameroun', 'senegal', 'cote d\'ivoire', 'chreol empire', 'grèce afrique', 'virement iban', 'paypal', 'ZEN bank'],
    image: 'https://chreol.github.io/ChreolChangeMoney/og-image.jpg',
    type: 'website' as const,
  },

  setTitle(title: string): void {
    document.title = title;
    this.updateMeta('og:title', title);
    this.updateMeta('twitter:title', title);
  },

  setDescription(description: string): void {
    this.updateMeta('description', description, true);
    this.updateMeta('og:description', description);
    this.updateMeta('twitter:description', description);
  },

  setCanonical(url: string): void {
    let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = url;
  },

  updateMeta(property: string, content: string, nameAttr = false): void {
    let meta = document.querySelector(`meta[${nameAttr ? 'name' : 'property'}="${property}"]`) as HTMLMetaElement;
    if (!meta) {
      meta = document.createElement('meta');
      if (nameAttr) {
        meta.name = property;
      } else {
        meta.setAttribute('property', property);
      }
      document.head.appendChild(meta);
    }
    meta.content = content;
  },

  addStructuredData(data: Record<string, unknown>, key?: string): void {
    // Avec une clé : on remplace uniquement le même bloc (ex. FAQ) sans écraser le reste
    if (key) {
      document.querySelectorAll(`script[type="application/ld+json"][data-key="${key}"]`).forEach(el => el.remove());
    } else {
      document.querySelectorAll('script[type="application/ld+json"][data-dynamic="true"]').forEach(el => el.remove());
    }

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-dynamic', 'true');
    if (key) script.setAttribute('data-key', key);
    script.textContent = JSON.stringify(data);
    document.head.appendChild(script);
  },

  init(config: Partial<SEOConfig> = {}): void {
    const liveDescription = this.defaults.description.replace('1 € = 650 FCFA', `1 € = ${getSendRate()} FCFA`);
    const final = { ...this.defaults, description: liveDescription, ...config };
    
    // Meta de base
    this.setTitle(final.title);
    this.setDescription(final.description);
    
    // Keywords
    if (final.keywords?.length) {
      this.updateMeta('keywords', final.keywords.join(', '), true);
    }
    
    // Open Graph
    this.updateMeta('og:type', final.type || 'website');
    this.updateMeta('og:site_name', 'CHREOL EMPIRE');
    this.updateMeta('og:locale', 'fr_FR');
    if (final.image) {
      this.updateMeta('og:image', final.image);
      this.updateMeta('og:image:width', '1200');
      this.updateMeta('og:image:height', '630');
      this.updateMeta('twitter:image', final.image);
    }
    
    // Twitter Card
    this.updateMeta('twitter:card', 'summary_large_image');
    this.updateMeta('twitter:site', '@ChreolEmpire');
    
    // Canonical
    if (final.canonical) {
      this.setCanonical(final.canonical);
    }
    
    // Structured Data JSON-LD principal
    this.addStructuredData({
      '@context': 'https://schema.org',
      '@type': 'FinancialService',
      name: 'CHREOL EMPIRE Change-Money',
      description: final.description,
      url: final.canonical || window.location.origin,
      telephone: '+306973598677',
      priceRange: '€€',
      paymentAccepted: 'Cash,Mobile Money,Bank Transfer,PayPal',
      currenciesAccepted: 'EUR,XOF,XAF',
      areaServed: ['GR', 'CM', 'CI', 'SN', 'ML', 'BF', 'TG', 'BJ', 'NE', 'GW', 'GA', 'GQ', 'CG', 'CD', 'NG', 'GH'],
      openingHours: 'Mo-Su 08:00-22:00',
      sameAs: [
        'https://wa.me/306973598677',
      ],
      // Note : pas d'aggregateRating fictif — Google exige des avis réels et visibles.
    });

    // FAQ Structured Data (si des éléments FAQ existent dans le DOM)
    this.addFAQStructuredData();
  },

  addFAQStructuredData(): void {
    const pairs: Array<{ q: string; a: string }> = [];

    // Format actuel de l'accueil : colonnes FAQ (.faq-col article > h3 + p)
    document.querySelectorAll('.faq-col article').forEach((item) => {
      const h3 = item.querySelector('h3');
      const p = item.querySelector('p');
      const q = h3?.textContent?.replace(/^\s*\d+\s*/, '').trim();
      const a = p?.textContent?.trim();
      if (q && a) pairs.push({ q, a });
    });

    // Grille FAQ de la page Services ([data-faq-grid] > div > h3 + p)
    document.querySelectorAll('[data-faq-grid] > div').forEach((item) => {
      const q = item.querySelector('h3')?.textContent?.trim();
      const a = item.querySelector('p')?.textContent?.trim();
      if (q && a) pairs.push({ q, a });
    });

    // Format cartes <details class="faq-card"> (accueil/services)
    document.querySelectorAll('details.faq-card').forEach((item) => {
      const q = item.querySelector('.faq-qtext')?.textContent?.trim();
      const a = item.querySelector('.faq-a')?.textContent?.trim();
      if (q && a) pairs.push({ q, a });
    });

    // Ancien format itemprop (compat)
    if (!pairs.length) {
      document.querySelectorAll('.faq-item[itemscope]').forEach((item) => {
        const q = item.querySelector('[itemprop="name"]')?.textContent?.trim();
        const a = item.querySelector('[itemprop="text"]')?.textContent?.trim();
        if (q && a) pairs.push({ q, a });
      });
    }

    if (!pairs.length) return;

    const faqData = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: pairs.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    };

    this.addStructuredData(faqData, 'faq');
  },

  addLocalBusinessData(): void {
    this.addStructuredData({
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: 'CHREOL EMPIRE Change-Money',
      image: this.defaults.image,
      '@id': `${window.location.origin}#business`,
      url: window.location.origin,
      telephone: '+306973598677',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Athènes',
        addressCountry: 'GR',
      },
      geo: {
        '@type': 'GeoCoordinates',
        latitude: 37.9838,
        longitude: 23.7275,
      },
      openingHoursSpecification: {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],
        opens: '08:00',
        closes: '22:00',
      },
      priceRange: '€€',
    });
  }
};