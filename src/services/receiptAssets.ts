import logoAssetUrl from '@/../assets/Logo_Chreol_Empire_revue-removebg-preview.png';
import b2bLogoAssetUrl from '@/../assets/logo-chreol-b2b.png';
import jpegLogoAssetUrl from '@/../assets/Logo Chreol Empire revue.jpeg';
import mtnImgUrl from '@/../assets/Mtn_Money.webp';
import orangeImgUrl from '@/../assets/oange_Money.webp';
import waveImgUrl from '@/../assets/wave.webp';
import airtelImgUrl from '@/../assets/airtel.webp';
import paypalImgUrl from '@/../assets/paypal.webp';
import bankImgUrl from '@/../assets/virement-bancaire.png';
import type { MobileMoneyOperator, ReceiptChannel } from '@/types/receipt';
import { getSupabaseClient } from '@/services/supabaseClient';

export type ProjectLogoKey = 'main_png' | 'b2b_png' | 'revue_jpeg';

export interface ProjectLogoOption {
  key: ProjectLogoKey;
  label: string;
  filename: string;
  url: string;
}

export const PROJECT_LOGO_OPTIONS: ProjectLogoOption[] = [
  {
    key: 'main_png',
    label: 'Logo principal (transparent PNG)',
    filename: 'assets/Logo_Chreol_Empire_revue-removebg-preview.png',
    url: logoAssetUrl,
  },
  {
    key: 'b2b_png',
    label: 'Logo Chreol Empire B2B (PNG)',
    filename: 'assets/logo-chreol-b2b.png',
    url: b2bLogoAssetUrl,
  },
  {
    key: 'revue_jpeg',
    label: 'Logo Chreol Empire revue (JPEG)',
    filename: 'assets/Logo Chreol Empire revue.jpeg',
    url: jpegLogoAssetUrl,
  },
];

export interface ReceiptInlineAssets {
  logoDataUrl: string;
  selectedLogoKey: ProjectLogoKey;
  b2bLogoDataUrl: string;
  cachetDataUrl: string;
  signatureDataUrl: string;
  hasCustomCachet: boolean;
  hasCustomSignature: boolean;
  hasCustomB2BLogo: boolean;
  channelLogos: Record<ReceiptChannel, string>;
  operatorLogos: Record<MobileMoneyOperator, string>;
}

const CUSTOM_CACHET_KEY = 'chreol_custom_cachet_b64';
const CUSTOM_SIGNATURE_KEY = 'chreol_custom_signature_b64';
const CUSTOM_B2B_LOGO_KEY = 'chreol_custom_b2b_logo_b64';
const SELECTED_LOGO_KEY = 'chreol_selected_project_logo_key';

function utf8ToBase64(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

const FALLBACK_CACHET_SVG = utf8ToBase64(`
<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
  <g transform="rotate(-12 80 80)" opacity="0.88">
    <circle cx="80" cy="80" r="68" fill="none" stroke="#92400E" stroke-width="3.5"/>
    <circle cx="80" cy="80" r="60" fill="none" stroke="#C59A4A" stroke-width="1.5" stroke-dasharray="4 3"/>
    <circle cx="80" cy="80" r="40" fill="none" stroke="#92400E" stroke-width="1.5"/>
    <text x="80" y="34" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10" font-weight="800" fill="#92400E" letter-spacing="1.2">CHREOL EMPIRE SARL</text>
    <text x="80" y="76" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="900" fill="#92400E" letter-spacing="1">CERTIFIÉ</text>
    <text x="80" y="92" text-anchor="middle" font-family="system-ui, sans-serif" font-size="8.5" font-weight="700" fill="#C59A4A" letter-spacing="0.8">DOUALA · CAMEROUN</text>
    <text x="80" y="132" text-anchor="middle" font-family="system-ui, sans-serif" font-size="9" font-weight="700" fill="#92400E" letter-spacing="1">TRANSFERT OFFICIEL</text>
  </g>
</svg>
`);

const FALLBACK_SIGNATURE_SVG = utf8ToBase64(`
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="64" viewBox="0 0 180 64">
  <path d="M18 44 C26 16, 40 14, 44 40 C48 56, 62 20, 74 34 C82 44, 90 24, 102 36 C112 44, 128 24, 146 30 C156 33, 162 28, 168 25" fill="none" stroke="#171310" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M22 50 Q 90 42 160 47" fill="none" stroke="#C59A4A" stroke-width="1.4" stroke-linecap="round"/>
</svg>
`);

async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('FileReader result is not a string'));
        }
      };
      reader.onerror = () => reject(new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

let cachedAssets: ReceiptInlineAssets | null = null;

function getAssetStorageKey(kind: 'cachet' | 'signature' | 'b2b_logo'): string {
  if (kind === 'cachet') return CUSTOM_CACHET_KEY;
  if (kind === 'signature') return CUSTOM_SIGNATURE_KEY;
  return CUSTOM_B2B_LOGO_KEY;
}

function setLocalAssetBase64(kind: 'cachet' | 'signature' | 'b2b_logo', dataUrl: string | null): void {
  const key = getAssetStorageKey(kind);
  try {
    if (dataUrl) {
      localStorage.setItem(key, dataUrl);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function getLocalAssetBase64(kind: 'cachet' | 'signature' | 'b2b_logo'): string | null {
  const key = getAssetStorageKey(kind);
  try {
    const val = localStorage.getItem(key);
    return val && val.startsWith('data:image/') ? val : null;
  } catch {
    return null;
  }
}

export function getSelectedProjectLogoKey(): ProjectLogoKey {
  try {
    const val = localStorage.getItem(SELECTED_LOGO_KEY) as ProjectLogoKey | null;
    if (val && PROJECT_LOGO_OPTIONS.some((o) => o.key === val)) return val;
  } catch {
    // ignore
  }
  return 'main_png';
}

export function setSelectedProjectLogoKey(key: ProjectLogoKey): void {
  try {
    localStorage.setItem(SELECTED_LOGO_KEY, key);
  } catch {
    // ignore
  }
  cachedAssets = null;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  if (!dataUrl.startsWith('data:image/')) return null;
  const [header, b64] = dataUrl.split(',');
  if (!b64) return null;
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  if (mime === 'image/svg+xml') return null; // Les clients mail (Gmail/Outlook) bloquent le SVG
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Synchronise le logo du projet (+ cachet/signature raster) vers le bucket public `receipts-assets`
 * pour que l'Edge Function Brevo dispose d'URLs publiques fiables.
 */
export async function syncPublicEmailAssetsToSupabase(
  assets: ReceiptInlineAssets
): Promise<{ uploaded: string[]; skipped: string[] }> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase non configuré.');
  }

  const uploaded: string[] = [];
  const skipped: string[] = [];

  const targets: Array<{ baseName: string; dataUrl: string }> = [
    { baseName: 'logo', dataUrl: assets.logoDataUrl },
    { baseName: 'cachet', dataUrl: assets.cachetDataUrl },
    { baseName: 'signature', dataUrl: assets.signatureDataUrl },
  ];

  for (const item of targets) {
    const blob = dataUrlToBlob(item.dataUrl);
    if (!blob) {
      skipped.push(item.baseName);
      continue;
    }
    const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
    const path = `${item.baseName}.${ext}`;
    const { error } = await client.storage.from('receipts-assets').upload(path, blob, {
      contentType: blob.type,
      upsert: true,
    });
    if (error) {
      throw new Error(`Upload ${path} échoué : ${error.message}`);
    }
    uploaded.push(path);
  }

  return { uploaded, skipped };
}

/**
 * Sauvegarde le cachet, la signature ou le logo B2B en base64 (et Supabase pour cachet/signature).
 */
export async function saveCustomAssetBase64(
  kind: 'cachet' | 'signature' | 'b2b_logo',
  dataUrl: string | null
): Promise<void> {
  setLocalAssetBase64(kind, dataUrl);
  cachedAssets = null;

  if (kind === 'b2b_logo') return;

  const client = getSupabaseClient();
  if (!client) return;

  if (dataUrl) {
    await client
      .from('admin_assets')
      .upsert(
        { key: kind, data_url: dataUrl, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
  } else {
    await client.from('admin_assets').delete().eq('key', kind);
  }
}

async function fetchAssetsFromSupabase(): Promise<{
  cachet: string | null;
  signature: string | null;
}> {
  const client = getSupabaseClient();
  if (!client) return { cachet: null, signature: null };

  try {
    const { data, error } = await client
      .from('admin_assets')
      .select('key, data_url')
      .in('key', ['cachet', 'signature']);

    if (error || !data) return { cachet: null, signature: null };

    let cachet: string | null = null;
    let signature: string | null = null;
    for (const row of data as Array<{ key: string; data_url: string }>) {
      if (row.key === 'cachet' && row.data_url.startsWith('data:image/')) {
        cachet = row.data_url;
        setLocalAssetBase64('cachet', cachet);
      } else if (row.key === 'signature' && row.data_url.startsWith('data:image/')) {
        signature = row.data_url;
        setLocalAssetBase64('signature', signature);
      }
    }
    return { cachet, signature };
  } catch {
    return { cachet: null, signature: null };
  }
}

/**
 * Précharge et inline en base64 le logo, le cachet, la signature et les logos de paiement.
 */
export async function loadReceiptInlineAssets(): Promise<ReceiptInlineAssets> {
  if (cachedAssets) return cachedAssets;

  const selectedLogoKey = getSelectedProjectLogoKey();
  const selectedLogoOption =
    PROJECT_LOGO_OPTIONS.find((o) => o.key === selectedLogoKey) ?? PROJECT_LOGO_OPTIONS[0];

  const [
    supaAssets,
    logo,
    b2bLogo,
    mtn,
    orange,
    wave,
    airtel,
    paypal,
    bank,
  ] = await Promise.all([
    fetchAssetsFromSupabase(),
    fetchAsDataUrl(selectedLogoOption.url),
    fetchAsDataUrl(b2bLogoAssetUrl),
    fetchAsDataUrl(mtnImgUrl),
    fetchAsDataUrl(orangeImgUrl),
    fetchAsDataUrl(waveImgUrl),
    fetchAsDataUrl(airtelImgUrl),
    fetchAsDataUrl(paypalImgUrl),
    fetchAsDataUrl(bankImgUrl),
  ]);

  const customCachet = supaAssets.cachet ?? getLocalAssetBase64('cachet');
  const customSignature = supaAssets.signature ?? getLocalAssetBase64('signature');
  const customB2BLogo = getLocalAssetBase64('b2b_logo');

  const [diskCachet, diskSignature] = await Promise.all([
    customCachet ? Promise.resolve(null) : fetchAsDataUrl('/assets/cachet-chreol.png'),
    customSignature ? Promise.resolve(null) : fetchAsDataUrl('/assets/signature-chreol.png'),
  ]);

  const mtnData = mtn ?? mtnImgUrl;
  const orangeData = orange ?? orangeImgUrl;
  const waveData = wave ?? waveImgUrl;
  const airtelData = airtel ?? airtelImgUrl;
  const paypalData = paypal ?? paypalImgUrl;
  const bankData = bank ?? bankImgUrl;
  const logoData = logo ?? selectedLogoOption.url;

  cachedAssets = {
    logoDataUrl: logoData,
    selectedLogoKey,
    b2bLogoDataUrl: customB2BLogo ?? b2bLogo ?? b2bLogoAssetUrl,
    cachetDataUrl: customCachet ?? diskCachet ?? FALLBACK_CACHET_SVG,
    signatureDataUrl: customSignature ?? diskSignature ?? FALLBACK_SIGNATURE_SVG,
    hasCustomCachet: Boolean(customCachet),
    hasCustomSignature: Boolean(customSignature),
    hasCustomB2BLogo: Boolean(customB2BLogo),
    channelLogos: {
      mobile_money: logoData,
      virement: bankData,
      paypal: paypalData,
    },
    operatorLogos: {
      'Orange Money': orangeData,
      'MTN Mobile Money': mtnData,
      Wave: waveData,
      'Moov Money': logoData,
      'Airtel Money': airtelData,
      Autre: logoData,
    },
  };
  return cachedAssets;
}
