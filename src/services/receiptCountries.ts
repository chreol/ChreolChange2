export interface CountryOption {
  name: string;
  flag: string;
}

export const COUNTRY_OPTIONS: CountryOption[] = [
  { name: 'Cameroun', flag: '🇨🇲' },
  { name: "Côte d'Ivoire", flag: '🇨🇮' },
  { name: 'Sénégal', flag: '🇸🇳' },
  { name: 'Mali', flag: '🇲🇱' },
  { name: 'Burkina Faso', flag: '🇧🇫' },
  { name: 'Bénin', flag: '🇧🇯' },
  { name: 'Togo', flag: '🇹🇬' },
  { name: 'Niger', flag: '🇳🇪' },
  { name: 'Guinée', flag: '🇬🇳' },
  { name: 'Gabon', flag: '🇬🇦' },
  { name: 'Congo-Brazzaville', flag: '🇨🇬' },
  { name: 'RD Congo', flag: '🇨🇩' },
  { name: 'France', flag: '🇫🇷' },
  { name: 'Grèce', flag: '🇬🇷' },
  { name: 'Allemagne', flag: '🇩🇪' },
  { name: 'Belgique', flag: '🇧🇪' },
  { name: 'Suisse', flag: '🇨🇭' },
  { name: 'Royaume-Uni', flag: '🇬🇧' },
  { name: 'États-Unis', flag: '🇺🇸' },
  { name: 'Canada', flag: '🇨🇦' },
  { name: 'Autre', flag: '🌍' },
];

export function getCountryDisplay(country: string, customCountry?: string): string {
  if (country === 'Autre') {
    const custom = (customCountry ?? '').trim();
    return custom ? `🌍 ${custom}` : '🌍 Autre';
  }
  const found = COUNTRY_OPTIONS.find((c) => c.name === country);
  return found ? `${found.flag} ${found.name}` : `🌍 ${country || '—'}`;
}
