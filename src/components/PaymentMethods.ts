export type AcceptedPaymentMethod = 'ESPECES' | 'IRIS' | 'VIREMENT' | 'PAYPAL' | 'ZEN';

export interface PaymentDetailField {
  label: string;
  value: string;
  copyValue?: string;
}

export interface PaymentMethodInfo {
  id: AcceptedPaymentMethod;
  label: string;
  summary: string;
  details: string[];
  fields: PaymentDetailField[];
  notes: string[];
}

function detailsFrom(fields: PaymentDetailField[], notes: string[]): string[] {
  return [...fields.map((field) => `${field.label} : ${field.value}`), ...notes];
}

const ESPECES_FIELDS: PaymentDetailField[] = [
  {
    label: 'Lieu',
    value: 'Restaurant Pakistanais, Tenedou 4, Platia Amerikis, 11252 Athènes',
  },
];
const ESPECES_NOTES = ['Indiquez le numéro de commande lors du dépôt.'];

const IRIS_FIELDS: PaymentDetailField[] = [
  { label: 'TSAYEM', value: '694 407 4660', copyValue: '6944074660' },
  { label: 'MBARGA', value: '694 358 1891', copyValue: '6943581891' },
];

const VIREMENT_FIELDS: PaymentDetailField[] = [
  { label: 'Alphabank · IBAN', value: 'GR22 0140 1040 1040 0231 0027 911', copyValue: 'GR2201401040104002310027911' },
  { label: 'Alphabank · BIC', value: 'CRBAGRAAXXX' },
  { label: 'Alphabank · Titulaire', value: 'Mathieu Mathilde Mbarga' },
  { label: 'Piraeus Bank SA · IBAN', value: 'GR25 0172 0980 0050 9811 4578 833', copyValue: 'GR2501720980005098114578833' },
  { label: 'Piraeus Bank SA · BIC', value: 'PIRBGRAAXXX' },
  { label: 'Piraeus Bank SA · Titulaire', value: 'Tsayem Tchinda Blondel' },
];

const PAYPAL_FIELDS: PaymentDetailField[] = [
  { label: 'Adresse PayPal', value: 'larambambo@gmail.com' },
];
const PAYPAL_NOTES = ['Envoyez comme « Famille et amis ».'];

const ZEN_FIELDS: PaymentDetailField[] = [
  { label: 'IBAN', value: 'LT08 3130 0101 2199 6568', copyValue: 'LT083130010121996568' },
  { label: 'BIC', value: 'BZENLT22' },
  { label: 'Titulaire', value: 'BLONDEL TSAYEM TCHINDA' },
  { label: 'Adresse', value: 'Lefkosias 15, 11252 Athènes, Grèce — ZEN (Lituanie)' },
];

export const ACCEPTED_PAYMENT_METHODS: PaymentMethodInfo[] = [
  {
    id: 'ESPECES',
    label: 'Espèces à Athènes',
    summary: 'Dépôt au Restaurant Pakistanais, Tenedou 4, Platia Amerikis',
    fields: ESPECES_FIELDS,
    notes: ESPECES_NOTES,
    details: detailsFrom(ESPECES_FIELDS, ESPECES_NOTES),
  },
  {
    id: 'IRIS',
    label: 'IRIS',
    summary: 'Virement instantané Grèce',
    fields: IRIS_FIELDS,
    notes: [],
    details: detailsFrom(IRIS_FIELDS, []),
  },
  {
    id: 'VIREMENT',
    label: 'Virement bancaire',
    summary: 'Alphabank ou Piraeus Bank',
    fields: VIREMENT_FIELDS,
    notes: [],
    details: detailsFrom(VIREMENT_FIELDS, []),
  },
  {
    id: 'PAYPAL',
    label: 'PayPal',
    summary: 'Paiement international',
    fields: PAYPAL_FIELDS,
    notes: PAYPAL_NOTES,
    details: detailsFrom(PAYPAL_FIELDS, PAYPAL_NOTES),
  },
  {
    id: 'ZEN',
    label: 'ZEN International',
    summary: 'Virement SEPA international',
    fields: ZEN_FIELDS,
    notes: [],
    details: detailsFrom(ZEN_FIELDS, []),
  },
];

export function isAcceptedPaymentMethod(value: string): value is AcceptedPaymentMethod {
  return ACCEPTED_PAYMENT_METHODS.some((method) => method.id === value);
}

export function paymentMethodInfo(id: AcceptedPaymentMethod): PaymentMethodInfo {
  return ACCEPTED_PAYMENT_METHODS.find((method) => method.id === id) ?? ACCEPTED_PAYMENT_METHODS[0];
}

export function paymentMethodLabel(id: string | null | undefined): string {
  if (!id || !isAcceptedPaymentMethod(id)) return 'Non renseigné';
  return paymentMethodInfo(id).label;
}

export function paymentMethodDetailsText(id: AcceptedPaymentMethod): string {
  const method = paymentMethodInfo(id);
  return [method.label, method.summary, ...method.details].join(' · ');
}

function escPaymentHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderPaymentMethodOptions(selected: AcceptedPaymentMethod): string {
  return ACCEPTED_PAYMENT_METHODS.map(
    (method) =>
      `<option value="${method.id}" ${selected === method.id ? 'selected' : ''}>${escPaymentHtml(method.label)} — ${escPaymentHtml(method.summary)}</option>`
  ).join('');
}

export function renderPaymentMethodDetailsHtml(id: AcceptedPaymentMethod): string {
  const method = paymentMethodInfo(id);
  return `
    <div class="font-bold text-amber-300 text-xs">${escPaymentHtml(method.label)}</div>
    ${method.fields
      .map(
        (field) => `
          <div class="flex items-start justify-between gap-2 rounded-lg border border-white/10 bg-[#081229] px-2.5 py-2">
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300/80">${escPaymentHtml(field.label)}</div>
              <div class="font-mono text-xs text-white break-all">${escPaymentHtml(field.value)}</div>
            </div>
            <button type="button" data-copy="${escPaymentHtml(field.copyValue ?? field.value)}" class="shrink-0 rounded-lg border border-amber-400/40 px-2 py-1 text-[11px] font-extrabold text-amber-300 cursor-pointer">Copier</button>
          </div>`
      )
      .join('')}
    ${method.notes.map((note) => `<div class="text-xs text-blue-100/80">${escPaymentHtml(note)}</div>`).join('')}
  `;
}
