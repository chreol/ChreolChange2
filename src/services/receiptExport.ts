import { toBlob, toCanvas, toJpeg, toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

export type ReceiptImageFormat = 'png' | 'jpeg' | 'webp';

export interface ExportShareOptions {
  receiptNumber: string;
  recipientFilenameSegment: string;
  senderPhone: string;
  controlCode: string;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Attend que toutes les images <img> du nœud d'export soient complètement chargées et décodées.
 */
export async function waitForImagesReady(element: HTMLElement): Promise<void> {
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        });
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore decode error on SVG data URLs in older engines
        }
      }
    })
  );
}

function getExportOptions(element: HTMLElement) {
  const width = element.offsetWidth || 440;
  const height = element.offsetHeight || 680;
  return {
    pixelRatio: 3,
    backgroundColor: '#FAF6EE',
    cacheBust: true,
    width,
    height,
  };
}

/**
 * Capture simultanément le PNG et le PDF en base64 (pour sauvegarde IndexedDB + Email/Telegram).
 */
export async function captureReceiptDataUrls(element: HTMLElement): Promise<{
  pngDataUrl: string;
  pdfDataUrl: string;
}> {
  await waitForImagesReady(element);
  const opts = getExportOptions(element);

  const [pngDataUrl, jpegDataUrl] = await Promise.all([
    toPng(element, opts),
    toJpeg(element, { ...opts, quality: 0.94 }),
  ]);

  const widthMm = 116;
  const heightMm = Math.max(160, Math.round((opts.height / opts.width) * widthMm * 10) / 10);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm + 16, heightMm + 16],
    compress: true,
  });
  pdf.addImage(jpegDataUrl, 'JPEG', 8, 8, widthMm, heightMm, undefined, 'FAST');
  const pdfDataUrl = pdf.output('datauristring');

  return { pngDataUrl, pdfDataUrl };
}

/**
 * Exporte le reçu en image haute résolution (PNG, JPG ou WebP).
 */
export async function exportReceiptAsImage(
  element: HTMLElement,
  receiptNumber: string,
  recipientSegment: string,
  format: ReceiptImageFormat
): Promise<{ blob: Blob; ext: string }> {
  await waitForImagesReady(element);
  const opts = getExportOptions(element);

  let blob: Blob;
  let ext: string;

  if (format === 'jpeg') {
    const dataUrl = await toJpeg(element, { ...opts, quality: 0.94 });
    const res = await fetch(dataUrl);
    blob = await res.blob();
    ext = 'jpg';
  } else if (format === 'webp') {
    const canvas = await toCanvas(element, opts);
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Impossible de générer le fichier WebP.'))),
        'image/webp',
        0.92
      );
    });
    ext = 'webp';
  } else {
    const dataUrl = await toPng(element, opts);
    const res = await fetch(dataUrl);
    blob = await res.blob();
    ext = 'png';
  }

  if (!blob || blob.size < 100) {
    throw new Error(`Le rendu ${ext.toUpperCase()} est vide.`);
  }
  triggerDownload(blob, `${receiptNumber}_${recipientSegment}.${ext}`);
  return { blob, ext };
}

/**
 * Exporte le reçu en PNG haute résolution (pixelRatio: 3).
 */
export async function exportReceiptAsPng(
  element: HTMLElement,
  receiptNumber: string,
  recipientSegment: string
): Promise<Blob> {
  const { blob } = await exportReceiptAsImage(element, receiptNumber, recipientSegment, 'png');
  return blob;
}

/**
 * Exporte le reçu en PDF (JPEG qualité 0.94 intégré dans jsPDF).
 */
export async function buildReceiptPdfBlob(element: HTMLElement): Promise<Blob> {
  await waitForImagesReady(element);
  const opts = getExportOptions(element);
  const jpegDataUrl = await toJpeg(element, {
    ...opts,
    quality: 0.94,
  });

  if (!jpegDataUrl || !jpegDataUrl.startsWith('data:image/jpeg')) {
    throw new Error('Impossible de générer l’image JPEG pour le PDF.');
  }

  const widthMm = 116;
  const heightMm = Math.max(160, Math.round((opts.height / opts.width) * widthMm * 10) / 10);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm + 16, heightMm + 16],
    compress: true,
  });

  pdf.addImage(jpegDataUrl, 'JPEG', 8, 8, widthMm, heightMm, undefined, 'FAST');
  return pdf.output('blob');
}

export async function exportReceiptAsPdf(
  element: HTMLElement,
  receiptNumber: string,
  recipientSegment: string
): Promise<Blob> {
  const blob = await buildReceiptPdfBlob(element);
  triggerDownload(blob, `${receiptNumber}_${recipientSegment}.pdf`);
  return blob;
}

/**
 * Copie l'image PNG du reçu dans le presse-papiers.
 */
export async function copyReceiptImageToClipboard(element: HTMLElement): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Le presse-papiers image n’est pas supporté sur ce navigateur.');
  }
  await waitForImagesReady(element);
  const blob = await toBlob(element, getExportOptions(element));
  if (!blob) {
    throw new Error('Impossible de capturer l’image du reçu.');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

/**
 * Partage le reçu sur WhatsApp :
 * 1) Web Share API Level 2 (navigator.share avec fichier) si supporté
 * 2) Fallback : téléchargement automatique du PDF + ouverture de wa.me avec message prérempli
 */
export async function shareReceiptOnWhatsApp(
  element: HTMLElement,
  options: ExportShareOptions
): Promise<'shared' | 'fallback'> {
  const message = `Bonjour, voici votre reçu CHREOL EMPIRE TRANSFERT n° ${options.receiptNumber} (Code de contrôle : ${options.controlCode}).`;
  const pdfFilename = `${options.receiptNumber}_${options.recipientFilenameSegment}.pdf`;
  const pdfBlob = await buildReceiptPdfBlob(element);
  const pdfFile = new File([pdfBlob], pdfFilename, { type: 'application/pdf' });

  const canShareFiles =
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [pdfFile] });

  if (canShareFiles) {
    await navigator.share({
      title: `Reçu ${options.receiptNumber} — CHREOL EMPIRE TRANSFERT`,
      text: message,
      files: [pdfFile],
    });
    return 'shared';
  }

  triggerDownload(pdfBlob, pdfFilename);
  const digits = options.senderPhone.replace(/[^\d]/g, '');
  const waUrl = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  window.open(waUrl, '_blank', 'noopener,noreferrer');
  return 'fallback';
}
