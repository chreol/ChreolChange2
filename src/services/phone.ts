// src/services/phone.ts
// Indicatifs, longueur nationale et opérateur Mobile Money d'après le préfixe.
// La portabilité n'est pas le cas général sur ces réseaux : le préfixe reste l'indice utilisé.

export type CameroonOperator = 'MTN' | 'Orange' | 'Nexttel' | 'Camtel';

export interface OperatorDetection {
  operator: CameroonOperator | null;
  prefix: string;
  supported: boolean;
  label?: string;
}

export interface DialCountry {
  dial: string;
  name: string;
  flag: string;
  /** Nombre de chiffres du numéro national, sans l'indicatif. */
  length: number;
}

export interface NetworkHit {
  country: string;
  dial: string;
  national: string;
  operator: string | null;
  label: string;
  /** Nom utilisé par les listes Mobile Money du facturier. */
  mmName: string;
  prefix: string;
}

export const DEFAULT_DIAL = '237';

export const DIAL_COUNTRIES: DialCountry[] = [
  { dial: '237', name: 'Cameroun', flag: '🇨🇲', length: 9 },
  { dial: '225', name: "Côte d'Ivoire", flag: '🇨🇮', length: 10 },
  { dial: '221', name: 'Sénégal', flag: '🇸🇳', length: 9 },
  { dial: '223', name: 'Mali', flag: '🇲🇱', length: 8 },
  { dial: '226', name: 'Burkina Faso', flag: '🇧🇫', length: 8 },
  { dial: '229', name: 'Bénin', flag: '🇧🇯', length: 10 },
  { dial: '228', name: 'Togo', flag: '🇹🇬', length: 8 },
  { dial: '227', name: 'Niger', flag: '🇳🇪', length: 8 },
  { dial: '224', name: 'Guinée', flag: '🇬🇳', length: 9 },
  { dial: '241', name: 'Gabon', flag: '🇬🇦', length: 8 },
  { dial: '242', name: 'Congo-Brazzaville', flag: '🇨🇬', length: 9 },
  { dial: '243', name: 'RD Congo', flag: '🇨🇩', length: 9 },
  { dial: '234', name: 'Nigeria', flag: '🇳🇬', length: 10 },
  { dial: '233', name: 'Ghana', flag: '🇬🇭', length: 9 },
  { dial: '33', name: 'France', flag: '🇫🇷', length: 9 },
  { dial: '30', name: 'Grèce', flag: '🇬🇷', length: 10 },
  { dial: '49', name: 'Allemagne', flag: '🇩🇪', length: 11 },
  { dial: '32', name: 'Belgique', flag: '🇧🇪', length: 9 },
  { dial: '41', name: 'Suisse', flag: '🇨🇭', length: 9 },
  { dial: '44', name: 'Royaume-Uni', flag: '🇬🇧', length: 10 },
  { dial: '1', name: 'États-Unis', flag: '🇺🇸', length: 10 },
  { dial: '1', name: 'Canada', flag: '🇨🇦', length: 10 },
  { dial: '245', name: 'Guinée-Bissau', flag: '🇬🇼', length: 7 },
  { dial: '240', name: 'Guinée Équatoriale', flag: '🇬🇶', length: 9 },
  { dial: '358', name: 'Finlande', flag: '🇫🇮', length: 10 },
  { dial: '370', name: 'Lituanie', flag: '🇱🇹', length: 8 },
];

const NAME_ALIASES: Record<string, string> = {
  'congo-kinshasa': 'RD Congo',
  'rdc': 'RD Congo',
  cameroon: 'Cameroun',
};

const DIALS_LONGEST = [...DIAL_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

const MTN_PREFIXES = ['650', '651', '652', '653', '654', '680', '681', '682', '683'];
const ORANGE_PREFIXES = ['655', '656', '657', '658', '659', '686', '687', '688', '689'];
const NEXTTEL_PREFIXES = ['684', '685'];

/** Préfixes nationaux, du plus long au plus court, par indicatif. */
const PREFIX_RULES: Record<string, { prefix: string; operator: string; label: string; mmName: string }[]> = {
  '225': [
    { prefix: '07', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '05', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '01', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
  ],
  '221': [
    { prefix: '77', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '78', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '76', operator: 'Free', label: 'Free Money', mmName: 'Autre' },
  ],
  '223': [
    { prefix: '7', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '9', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '6', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
  ],
  '226': [
    { prefix: '7', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '6', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '5', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
  ],
  '229': [
    { prefix: '0197', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '0196', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '0166', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '0167', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '0151', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '0152', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '0195', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '0194', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
  ],
  '228': [
    { prefix: '90', operator: 'Togocom', label: 'T-Money', mmName: 'Autre' },
    { prefix: '91', operator: 'Togocom', label: 'T-Money', mmName: 'Autre' },
    { prefix: '92', operator: 'Togocom', label: 'T-Money', mmName: 'Autre' },
    { prefix: '93', operator: 'Togocom', label: 'T-Money', mmName: 'Autre' },
    { prefix: '70', operator: 'Togocom', label: 'T-Money', mmName: 'Autre' },
    { prefix: '96', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '97', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '98', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '99', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
  ],
  '227': [
    { prefix: '90', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '91', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '92', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '96', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '97', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '98', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '99', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '94', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '95', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
  ],
  '241': [
    { prefix: '07', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '06', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
    { prefix: '05', operator: 'Moov', label: 'Moov Money', mmName: 'Moov Money' },
  ],
  '242': [
    { prefix: '06', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '05', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '04', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
  ],
  '243': [
    { prefix: '81', operator: 'Vodacom', label: 'M-Pesa', mmName: 'Autre' },
    { prefix: '82', operator: 'Vodacom', label: 'M-Pesa', mmName: 'Autre' },
    { prefix: '83', operator: 'Vodacom', label: 'M-Pesa', mmName: 'Autre' },
    { prefix: '84', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '85', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '89', operator: 'Orange', label: 'Orange Money', mmName: 'Orange Money' },
    { prefix: '97', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '98', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '99', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
  ],
  '233': [
    { prefix: '24', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '54', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '55', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '59', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '20', operator: 'Vodafone', label: 'Vodafone Cash', mmName: 'Autre' },
    { prefix: '50', operator: 'Vodafone', label: 'Vodafone Cash', mmName: 'Autre' },
    { prefix: '26', operator: 'AirtelTigo', label: 'AirtelTigo Money', mmName: 'Airtel Money' },
    { prefix: '27', operator: 'AirtelTigo', label: 'AirtelTigo Money', mmName: 'Airtel Money' },
    { prefix: '56', operator: 'AirtelTigo', label: 'AirtelTigo Money', mmName: 'Airtel Money' },
    { prefix: '57', operator: 'AirtelTigo', label: 'AirtelTigo Money', mmName: 'Airtel Money' },
  ],
  '234': [
    { prefix: '803', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '806', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '703', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '706', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '813', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '816', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '810', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '814', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '903', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '906', operator: 'MTN', label: 'MTN MoMo', mmName: 'MTN Mobile Money' },
    { prefix: '802', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '808', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '708', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '812', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '701', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '902', operator: 'Airtel', label: 'Airtel Money', mmName: 'Airtel Money' },
    { prefix: '805', operator: 'Glo', label: 'Glo Money', mmName: 'Autre' },
    { prefix: '807', operator: 'Glo', label: 'Glo Money', mmName: 'Autre' },
    { prefix: '705', operator: 'Glo', label: 'Glo Money', mmName: 'Autre' },
    { prefix: '815', operator: 'Glo', label: 'Glo Money', mmName: 'Autre' },
    { prefix: '811', operator: 'Glo', label: 'Glo Money', mmName: 'Autre' },
    { prefix: '905', operator: 'Glo', label: 'Glo Money', mmName: 'Autre' },
  ],
};

export function countryByDial(dial: string): DialCountry | undefined {
  return DIAL_COUNTRIES.find((c) => c.dial === dial.replace(/\D/g, ''));
}

export function countryByName(name: string): DialCountry | undefined {
  const raw = name.trim().toLowerCase();
  const key = NAME_ALIASES[raw] ?? name.trim();
  return DIAL_COUNTRIES.find((c) => c.name.toLowerCase() === key.toLowerCase());
}

export function nationalLength(dial: string): number {
  return countryByDial(dial)?.length ?? 12;
}

export function splitPhone(raw: string, fallbackDial = DEFAULT_DIAL): { dial: string; national: string } {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const international = trimmed.startsWith('+') || trimmed.startsWith('00') || digits.length > 10;
  if (international) {
    const hit = DIALS_LONGEST.find((c) => digits.startsWith(c.dial) && digits.length > c.dial.length);
    if (hit) return { dial: hit.dial, national: digits.slice(hit.dial.length) };
    if (digits.startsWith(fallbackDial)) return { dial: fallbackDial, national: digits.slice(fallbackDial.length) };
  }
  if (digits.startsWith('0') && fallbackDial !== '225') digits = digits.replace(/^0+/, '');
  return { dial: fallbackDial, national: digits };
}

export function formatInternational(dial: string, national: string): string {
  const code = dial.replace(/\D/g, '') || DEFAULT_DIAL;
  const local = national.replace(/\D/g, '');
  if (!local) return '';
  return `+${code}${local}`;
}

export function isCompletePhone(raw: string): boolean {
  const { dial, national } = splitPhone(raw);
  if (!national) return false;
  const expected = countryByDial(dial)?.length;
  if (!expected) return national.length >= 6 && national.length <= 12;
  return national.length === expected;
}

export function detectCameroonOperator(phone: string): OperatorDetection {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('237') && digits.length >= 11) digits = digits.slice(3);

  if (digits.length < 2) return { operator: null, prefix: digits, supported: false };

  const p3 = digits.slice(0, 3);
  const p2 = digits.slice(0, 2);

  if (MTN_PREFIXES.includes(p3) || p2 === '67') {
    return { operator: 'MTN', prefix: p3, supported: true, label: 'MTN MoMo' };
  }
  if (ORANGE_PREFIXES.includes(p3) || p2 === '69' || p2 === '64') {
    return { operator: 'Orange', prefix: p3, supported: true, label: 'Orange Money' };
  }
  if (NEXTTEL_PREFIXES.includes(p3) || p2 === '66') {
    return { operator: 'Nexttel', prefix: p3, supported: false, label: 'Nexttel' };
  }
  if (p2 === '62' || p2 === '24') {
    return { operator: 'Camtel', prefix: p3, supported: false, label: 'Camtel' };
  }
  return { operator: null, prefix: p3, supported: false };
}

export function detectNetwork(raw: string, fallbackDial = DEFAULT_DIAL): NetworkHit | null {
  const { dial, national } = splitPhone(raw, fallbackDial);
  const country = countryByDial(dial);
  if (!national) return null;

  if (dial === '237') {
    const det = detectCameroonOperator(national);
    const mmName = det.operator === 'MTN' ? 'MTN Mobile Money' : det.operator === 'Orange' ? 'Orange Money' : '';
    return {
      country: 'Cameroun',
      dial,
      national,
      operator: det.supported ? det.operator : det.operator,
      label: det.label ?? '',
      mmName: det.supported ? mmName : '',
      prefix: det.prefix,
    };
  }

  const rules = [...(PREFIX_RULES[dial] ?? [])].sort((a, b) => b.prefix.length - a.prefix.length);
  const rule = rules.find((r) => national.startsWith(r.prefix));
  return {
    country: country?.name ?? '',
    dial,
    national,
    operator: rule?.operator ?? null,
    label: rule?.label ?? '',
    mmName: rule?.mmName ?? '',
    prefix: rule?.prefix ?? national.slice(0, 3),
  };
}
