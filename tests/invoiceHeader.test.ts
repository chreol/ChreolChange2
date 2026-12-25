import { describe, expect, it } from 'vitest';
import {
  CHREOL_INVOICE_BRAND,
  CHREOL_INVOICE_PHONE,
  CHREOL_INVOICE_WEBSITE,
  renderInvoiceHeader,
} from '../src/components/receipt/invoiceHeader';

describe('invoice header', () => {
  it('renders the CHREOL banner, contacts and French reference pill', () => {
    const html = renderInvoiceHeader({
      logoSrc: 'data:image/png;base64,abc',
      documentTitle: 'Reçu officiel',
      reference: 'CET-20261226-0001',
    });

    expect(html).toContain(CHREOL_INVOICE_BRAND);
    expect(html).toContain(CHREOL_INVOICE_WEBSITE);
    expect(html).toContain(CHREOL_INVOICE_PHONE);
    expect(html).toContain('Reçu officiel');
    expect(html).toContain('Réf. transaction :');
    expect(html).toContain('CET-20261226-0001');
    expect(html).toContain('<svg');
    expect(html).not.toContain('rozeremit');
    expect(html).not.toContain('Roze Remit');
    expect(html).not.toContain('support@');
    expect(html).not.toContain('DOCUMENT CERTIFIÉ');
  });

  it('places the compact certified strip at the bottom of the yellow band', () => {
    const html = renderInvoiceHeader({
      logoSrc: 'data:image/png;base64,abc',
      documentTitle: 'Reçu officiel',
      reference: 'CET-20261226-0001',
      certifiedStrip: true,
    });

    expect(html).toContain('CHREOL EMPIRE · DOCUMENT CERTIFIÉ');
    expect(html).toContain('PREUVE HORODATÉE');
    expect(html).toContain('font-size:7.5px');
    expect(html.indexOf('Réf. transaction :')).toBeLessThan(html.indexOf('DOCUMENT CERTIFIÉ'));
  });
});
