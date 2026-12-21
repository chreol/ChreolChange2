// src/services/phone.ts
// Détection de l'opérateur mobile camerounais à partir du préfixe (numéro national à 9 chiffres).
// Référentiel : plan de numérotation ART (2014) + métadonnées libphonenumber (Google).
// La portabilité n'étant pas active au Cameroun, le préfixe identifie fiablement l'opérateur.

export type CameroonOperator = 'MTN' | 'Orange' | 'Nexttel' | 'Camtel';

export interface OperatorDetection {
  operator: CameroonOperator | null;
  prefix: string;
  supported: boolean;
  label?: string;
}

const MTN_PREFIXES = ['650', '651', '652', '653', '654', '680', '681', '682', '683'];
const ORANGE_PREFIXES = ['655', '656', '657', '658', '659', '686', '687', '688', '689'];
const NEXTTEL_PREFIXES = ['684', '685'];

export function detectCameroonOperator(phone: string): OperatorDetection {
  let digits = phone.replace(/\D/g, '');
  // Accepte aussi un numéro saisi au format international (+237XXXXXXXXX)
  if (digits.startsWith('237') && digits.length === 12) digits = digits.slice(3);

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
