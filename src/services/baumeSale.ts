import { getDateKey } from '@/services/receiptStorage';

export const BAUME_UNIT_PRICE_EUR = 5;
export const BAUME_DELIVERY_FEE_EUR = 2;
export const BAUME_DELIVERY_RADIUS_KM = 5;
export const BAUME_PICKUP_PLACE =
  'Restaurant Pakistanais, Tenedou 4, Platia Amerikis, 11252 Athènes';
export const BAUME_PICKUP_MAPS_URL =
  'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent('Restaurant Pakistanais, Tenedou 4, Platia Amerikis, 11252 Athènes');
export const BAUME_DELIVERY_ZONE_TEXT =
  `Livraison uniquement dans les alentours de Platia Amerikis, dans un rayon de ${BAUME_DELIVERY_RADIUS_KM} km.`;

export type BaumeFulfillment = 'RETRAIT' | 'LIVRAISON';

export const BAUME_PRODUCTS = [
  { id: 'francois', name: 'Baume François' },
  { id: 'leon', name: 'Baume Leon' },
] as const;

export type BaumeProductId = (typeof BAUME_PRODUCTS)[number]['id'];

export const BAUME_PRODUCT_NAME = 'Baumes';

export function isBaumeProductId(value: string): value is BaumeProductId {
  return BAUME_PRODUCTS.some((product) => product.id === value);
}

export function baumeProductName(id: BaumeProductId): string {
  return BAUME_PRODUCTS.find((product) => product.id === id)?.name ?? BAUME_PRODUCTS[0].name;
}

export function normalizeBaumeQuantity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(99, Math.round(value)));
}

export function baumeSaleTotalEur(quantity: number): number {
  return Number((normalizeBaumeQuantity(quantity) * BAUME_UNIT_PRICE_EUR).toFixed(2));
}

export function baumeDeliveryFeeEur(fulfillment: BaumeFulfillment): number {
  return fulfillment === 'LIVRAISON' ? BAUME_DELIVERY_FEE_EUR : 0;
}

export function baumeOrderTotalEur(quantity: number, fulfillment: BaumeFulfillment): number {
  return Number((baumeSaleTotalEur(quantity) + baumeDeliveryFeeEur(fulfillment)).toFixed(2));
}

const FAR_DELIVERY_PLACE =
  /\b(thessalonik|thessalonique|patras|patra\b|heraklion|iraklio|larissa|volos|ioannina|chania|rhodes|rodos|corfu|kerkyra|piraeus|pirée|piree|glyfada|vouliagmeni|kifisia|kifissia|marousi|maroussi|aéroport|airport|spata|rafina|lavrio)\b/i;

const NEAR_DELIVERY_HINT =
  /(ath[eè]nes|athens|αθήνα|αθηνα|platia\s*amerik|πλατεία\s*αμερικ|kypsel|κυψέλ|patisia|πατήσ|victoria|βικτώρ|omonia|ομόνοια|exarchia|εξάρχ|kolonaki|κολωνάκ|ampelokip|αμπελόκηπ|gkyzi|γκύζη|attiki|αττική)/i;

const CENTRAL_ATHENS_POSTAL_RANGES: Array<[number, number]> = [
  [10431, 10447],
  [10551, 10564],
  [10671, 10683],
  [11141, 11147],
  [11251, 11257],
  [11361, 11364],
  [11471, 11476],
  [11521, 11528],
  [11631, 11636],
  [11741, 11745],
  [11851, 11855],
];

function extractGreekPostalCode(address: string): string | null {
  const match = address.match(/\b(\d{3})\s?(\d{2})\b/);
  return match ? `${match[1]}${match[2]}` : null;
}

function isCentralAthensPostal(code: string): boolean {
  const value = Number(code);
  return CENTRAL_ATHENS_POSTAL_RANGES.some(([from, to]) => value >= from && value <= to);
}

export function baumeDeliveryAddressIssue(address: string): string | null {
  const trimmed = address.trim();
  if (trimmed.length < 8) return 'Indiquez l’adresse de livraison.';
  if (FAR_DELIVERY_PLACE.test(trimmed)) {
    return `La livraison est uniquement possible dans un rayon de ${BAUME_DELIVERY_RADIUS_KM} km autour de Platia Amerikis.`;
  }
  const postal = extractGreekPostalCode(trimmed);
  if (postal && !isCentralAthensPostal(postal)) {
    return `Le code postal indiqué est hors du rayon de ${BAUME_DELIVERY_RADIUS_KM} km autour de Platia Amerikis.`;
  }
  if (!postal && !NEAR_DELIVERY_HINT.test(trimmed) && !/112\s*5[0-7]/.test(trimmed)) {
    return `Indiquez une adresse à Athènes, dans un rayon de ${BAUME_DELIVERY_RADIUS_KM} km autour de Platia Amerikis (quartier ou code postal).`;
  }
  return null;
}

export function nextBaumeNumberFromSaved(receiptNumbers: string[], date: Date = new Date()): string {
  const dateKey = getDateKey(date);
  let maxSaved = 0;
  const pattern = new RegExp(`^BAU-${dateKey}-(\\d+)$`, 'i');
  for (const receiptNumber of receiptNumbers) {
    const match = receiptNumber.trim().match(pattern);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    if (Number.isFinite(seq)) maxSaved = Math.max(maxSaved, seq);
  }
  return `BAU-${dateKey}-${String(Math.max(1, maxSaved + 1)).padStart(4, '0')}`;
}
