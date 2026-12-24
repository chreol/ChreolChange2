import { loyaltyQrPayload } from './loyaltyEmail.ts';
import type { LoyaltyCardRow } from './loyaltyCard.ts';

export async function loyaltyQrDataUrl(
  card: Pick<LoyaltyCardRow, 'card_number' | 'created_at' | 'first_name' | 'last_name' | 'phone' | 'email'>
): Promise<string> {
  try {
    const qrcode = await import('https://esm.sh/qrcode@1.5.4');
    const toDataURL = qrcode.toDataURL ?? qrcode.default?.toDataURL;
    if (!toDataURL) return '';
    return await toDataURL(loyaltyQrPayload(card), {
      margin: 1,
      width: 220,
      color: { dark: '#171310', light: '#FFFFFF' },
    });
  } catch {
    return '';
  }
}
