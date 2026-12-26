/** Lecture locale d'une photo ou d'une capture, puis proposition de champs à vérifier. */

export interface ScanFields {
  name: string;
  phone: string;
  amountEur: string;
  amountCfa: string;
  iban: string;
  bic: string;
  email: string;
  network: string;
}

export interface ScanReadResult {
  text: string;
  fields: ScanFields;
  reader: 'tesseract' | 'unavailable';
  message: string;
}

const EMPTY: ScanFields = {
  name: '',
  phone: '',
  amountEur: '',
  amountCfa: '',
  iban: '',
  bic: '',
  email: '',
  network: '',
};

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function firstMatch(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const hit = text.match(pattern);
    if (hit?.[1]) return clean(hit[1]);
  }
  return '';
}

/** Extrait les informations utiles d'un texte déjà lu. Ne décide rien à la place de la personne. */
export function parseTransferText(raw: string): ScanFields {
  const text = raw.replace(/\u00a0/g, ' ');
  const fields = { ...EMPTY };

  fields.email = firstMatch(text, [/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i]);
  fields.iban = firstMatch(text, [/\b([A-Z]{2}\d{2}[A-Z0-9]{10,30})\b/i]).replace(/\s+/g, '').toUpperCase();
  fields.bic = firstMatch(text, [/\b(?:BIC|SWIFT)\s*[:\-]?\s*([A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/i]).toUpperCase();

  const phoneHit = text.match(/(?:\+|00)?\s*(?:237|225|221|33|32|41|30)?[\s.\-]*\d(?:[\s.\-]?\d){7,12}/);
  if (phoneHit) fields.phone = phoneHit[0].replace(/[^\d+]/g, '');

  const eur = firstMatch(text, [
    /(?:montant|amount|total|envoyé|envoye|eur)\s*[:\-]?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur)/i,
    /(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur)\b/i,
  ]);
  if (eur) fields.amountEur = eur.replace(',', '.');

  const cfa = firstMatch(text, [
    /(?:montant|reçu|recu|fcfa|cfa|xaf|xof)\s*[:\-]?\s*(\d{1,3}(?:[ .\u00a0]\d{3})+|\d{4,})\s*(?:fcfa|cfa|xaf|xof)?/i,
    /(\d{1,3}(?:[ .\u00a0]\d{3})+|\d{4,})\s*(?:fcfa|cfa|xaf|xof)\b/i,
  ]);
  if (cfa) fields.amountCfa = cfa.replace(/[ .\u00a0]/g, '');

  fields.name = firstMatch(text, [
    /(?:bénéficiaire|beneficiaire|destinataire|nom(?:\s+complet)?|name)\s*[:\-]\s*([A-Za-zÀ-ÿ'’\- ]{3,60})/i,
  ]);

  const lower = text.toLowerCase();
  if (/\bmtn\b/.test(lower)) fields.network = 'MTN';
  else if (/\borange\b/.test(lower)) fields.network = 'Orange';
  else if (/\bwave\b/.test(lower)) fields.network = 'Wave';
  else if (/\bmoov\b/.test(lower)) fields.network = 'Moov';
  else if (/\bairtel\b/.test(lower)) fields.network = 'Airtel';

  return fields;
}

export function scanHasValues(fields: ScanFields): boolean {
  return Object.values(fields).some((value) => value.trim().length > 0);
}

/** Lit l'image dans le navigateur. Aucun service distant du projet n'est appelé pour décider l'envoi. */
export async function readTransferImage(file: File): Promise<ScanReadResult> {
  if (!file.type.startsWith('image/')) {
    return {
      text: '',
      fields: { ...EMPTY },
      reader: 'unavailable',
      message: 'Choisissez une photo ou une capture d’écran. Le PDF n’est pas lu ici.',
    };
  }

  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('fra');
    try {
      const result = await worker.recognize(file);
      const text = result.data.text || '';
      const fields = parseTransferText(text);
      return {
        text,
        fields,
        reader: 'tesseract',
        message: scanHasValues(fields)
          ? 'Vérifiez chaque champ. Corrigez ce qui ne correspond pas, puis remplissez le formulaire.'
          : 'L’image est lisible, mais aucun champ sûr n’a été trouvé. Recopiez les informations visibles, puis vérifiez.',
      };
    } finally {
      await worker.terminate();
    }
  } catch {
    return {
      text: '',
      fields: { ...EMPTY },
      reader: 'unavailable',
      message:
        'La lecture automatique n’a pas pu démarrer. Le projet n’a pas de service de lecture d’image côté serveur. Recopiez les informations visibles sur la photo, puis vérifiez le formulaire avant l’envoi.',
    };
  }
}
