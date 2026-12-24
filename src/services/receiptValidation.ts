import type { ReceiptFormData, ValidationResult } from '@/types/receipt';

const INTL_PHONE_RE = /^\+?[1-9]\d{6,14}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/;
const BIC_RE = /^[A-Z0-9]{8}([A-Z0-9]{3})?$/;

function cleanPhone(value: string): string {
  return value.replace(/[\s\-().]/g, '');
}

export function validateReceiptForm(data: ReceiptFormData): ValidationResult {
  const errors: Record<string, string> = {};

  if (!data.executingService.trim()) {
    errors.executingService = 'Le champ Canal / Service exécutant est requis.';
  }

  if (!cleanPhone(data.senderPhone) || !INTL_PHONE_RE.test(cleanPhone(data.senderPhone))) {
    errors.senderPhone = 'Numéro WhatsApp expéditeur requis au format international (ex: +33612345678).';
  }

  if (!Number.isFinite(data.amountEur) || data.amountEur <= 0) {
    errors.amountEur = 'Le montant encaissé doit être supérieur à 0 €.';
  }

  if (!data.operatorName.trim()) {
    errors.operatorName = 'Le nom ou code de l’opérateur est requis.';
  }

  if (!data.statusChosen) {
    errors.status = 'Choisissez l’état du reçu avant d’enregistrer.';
  }

  if (data.commissionManual) {
    if (!Number.isFinite(data.manualCommissionEur) || data.manualCommissionEur < 0) {
      errors.manualCommissionEur = 'La commission personnalisée doit être positive ou nulle.';
    } else if (data.manualCommissionEur > data.amountEur) {
      errors.manualCommissionEur = 'La commission ne peut pas dépasser le montant encaissé.';
    }
    if (data.commissionReason.trim().length < 5) {
      errors.commissionReason = 'Motif obligatoire (minimum 5 caractères) pour une commission personnalisée.';
    }
  }

  if (data.channel === 'mobile_money') {
    if (!data.mmCountry.trim()) {
      errors.mmCountry = 'Pays du bénéficiaire obligatoire.';
    } else if (data.mmCountry === 'Autre' && !(data.mmCustomCountry ?? '').trim()) {
      errors.mmCustomCountry = 'Veuillez saisir le nom du pays.';
    }
    if (!data.mmRecipientName.trim()) {
      errors.mmRecipientName = 'Nom complet du bénéficiaire obligatoire.';
    }
    const mmPhone = cleanPhone(data.mmRecipientPhone);
    if (!mmPhone || !INTL_PHONE_RE.test(mmPhone)) {
      errors.mmRecipientPhone = 'Numéro Mobile Money bénéficiaire invalide (format international).';
    }
    if (!Number.isFinite(data.exchangeRate) || data.exchangeRate <= 0) {
      errors.exchangeRate = 'Le taux de change doit être supérieur à 0.';
    }
  } else if (data.channel === 'virement') {
    if (!data.virRecipientName.trim()) {
      errors.virRecipientName = 'Nom complet du bénéficiaire obligatoire.';
    }
    const cleanIban = data.virIban.replace(/\s+/g, '').toUpperCase();
    if (!IBAN_RE.test(cleanIban)) {
      errors.virIban = 'Format IBAN invalide (ex: CM2110002000300040005000678).';
    }
    const cleanBic = data.virBic.replace(/\s+/g, '').toUpperCase();
    if (!BIC_RE.test(cleanBic)) {
      errors.virBic = 'Code BIC / SWIFT invalide (8 ou 11 caractères).';
    }
  } else if (data.channel === 'paypal') {
    const val = data.ppIdentifierValue.trim();
    if (!val) {
      errors.ppIdentifierValue = 'Identifiant PayPal du bénéficiaire obligatoire.';
    } else if (data.ppIdentifierType === 'email' && !EMAIL_RE.test(val)) {
      errors.ppIdentifierValue = 'Adresse email PayPal invalide.';
    } else if (data.ppIdentifierType === 'phone' && !INTL_PHONE_RE.test(cleanPhone(val))) {
      errors.ppIdentifierValue = 'Numéro PayPal invalide (format international).';
    } else if (
      (data.ppIdentifierType === 'paypal_me' || data.ppIdentifierType === 'direct_link') &&
      !/^https?:\/\/.+/i.test(val) &&
      !/^paypal\.me\/.+/i.test(val)
    ) {
      errors.ppIdentifierValue = 'Lien PayPal invalide (ex: https://paypal.me/nom).';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Masque partiellement un IBAN pour l'affichage sur le reçu.
 */
export function maskIban(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  if (clean.length <= 8) return clean;
  return `${clean.slice(0, 4)} **** **** ${clean.slice(-4)}`;
}

/**
 * Masque partiellement un identifiant PayPal (email, téléphone ou lien).
 */
export function maskPayPalIdentifier(value: string, type: ReceiptFormData['ppIdentifierType']): string {
  const trimmed = value.trim();
  if (!trimmed) return '—';
  if (type === 'email' && trimmed.includes('@')) {
    const [local, domain] = trimmed.split('@');
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  if (type === 'phone' && trimmed.length > 6) {
    return `${trimmed.slice(0, 4)} *** ${trimmed.slice(-3)}`;
  }
  return trimmed;
}

export function getRecipientDisplayName(data: ReceiptFormData): string {
  if (data.channel === 'mobile_money') return data.mmRecipientName.trim() || 'Beneficiaire';
  if (data.channel === 'virement') return data.virRecipientName.trim() || 'Beneficiaire';
  return data.ppRecipientName.trim() || data.ppIdentifierValue.trim() || 'Beneficiaire';
}

export function sanitizeFilenameSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Beneficiaire';
}
