import { describe, expect, it } from 'vitest';
import { parseTransferText, scanHasValues } from '../src/services/formScan';

describe('parseTransferText', () => {
  it('reads a Mobile Money screenshot in French', () => {
    const fields = parseTransferText(`
      Orange Money
      Bénéficiaire : Jean Mballa
      Téléphone : +237 690 12 34 56
      Montant : 150 €
      Reçu : 97 500 FCFA
    `);
    expect(fields.name).toContain('Jean Mballa');
    expect(fields.phone.replace(/\D/g, '')).toContain('237690123456');
    expect(fields.amountEur).toBe('150');
    expect(fields.amountCfa).toBe('97500');
    expect(fields.network).toBe('Orange');
    expect(scanHasValues(fields)).toBe(true);
  });

  it('reads an IBAN transfer note', () => {
    const fields = parseTransferText('Virement IBAN GR1601101250000000012300695 BIC ETHNGRAA');
    expect(fields.iban).toBe('GR1601101250000000012300695');
    expect(fields.bic).toBe('ETHNGRAA');
  });
});
