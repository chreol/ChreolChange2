import type { ReceiptChannel, ReceiptStatus, ReceiptStatusMeta } from '@/types/receipt';

export const STATUS_META: Record<ReceiptStatus, ReceiptStatusMeta> = {
  ENCAISSE: {
    code: 'ENCAISSE',
    shortLabel: 'Encaissé',
    badgeLabel: "ENCAISSÉ — EN ATTENTE D'ENVOI",
    footerMessage: "Fonds encaissés. Envoi en attente de traitement.",
    bgColor: '#FEF3C7',
    textColor: '#92400E',
    borderColor: '#C59A4A',
  },
  EN_COURS: {
    code: 'EN_COURS',
    shortLabel: 'En cours',
    badgeLabel: 'EN COURS DE TRAITEMENT',
    footerMessage: 'Transfert en cours de traitement.',
    bgColor: '#DBEAFE',
    textColor: '#1E40AF',
    borderColor: '#3B82F6',
  },
  ENVOYE: {
    code: 'ENVOYE',
    shortLabel: 'Envoyé',
    badgeLabel: 'ENVOYÉ AU BÉNÉFICIAIRE',
    footerMessage: 'Transfert exécuté avec succès.',
    bgColor: '#D1FAE5',
    textColor: '#065F46',
    borderColor: '#10B981',
  },
  PAYE: {
    code: 'PAYE',
    shortLabel: 'Payé',
    badgeLabel: 'PAYÉ — DÉCAISSÉ AU CLIENT',
    footerMessage: 'Fonds décaissés et remis au client avec succès.',
    bgColor: '#D1FAE5',
    textColor: '#065F46',
    borderColor: '#10B981',
  },
  ANNULE: {
    code: 'ANNULE',
    shortLabel: 'Annulé',
    badgeLabel: 'ANNULÉ — REMBOURSÉ',
    footerMessage: 'Transaction annulée. Remboursement effectué.',
    bgColor: '#FEE2E2',
    textColor: '#991B1B',
    borderColor: '#EF4444',
  },
};

function getStatusSvgIcon(status: ReceiptStatus): string {
  const base = 'width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"';
  switch (status) {
    case 'ENCAISSE':
      // Lucide Wallet
      return `<svg ${base}><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>`;
    case 'EN_COURS':
      // Lucide Loader
      return `<svg ${base}><path d="M12 2v4"/><path d="m16.2 7.8 2.9-2.9"/><path d="M18 12h4"/><path d="m16.2 16.2 2.9 2.9"/><path d="M12 18v4"/><path d="m4.9 19.1 2.9-2.9"/><path d="M2 12h4"/><path d="m4.9 4.9 2.9 2.9"/></svg>`;
    case 'ENVOYE':
    case 'PAYE':
      // Lucide CheckCircle2
      return `<svg ${base}><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>`;
    case 'ANNULE':
      // Lucide XCircle
      return `<svg ${base}><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>`;
  }
}

export function getChannelSvgIcon(channel: ReceiptChannel): string {
  const base = 'width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"';
  switch (channel) {
    case 'mobile_money':
      // Lucide Smartphone
      return `<svg ${base}><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>`;
    case 'virement':
      // Lucide Landmark
      return `<svg ${base}><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>`;
    case 'paypal':
      // Lucide Wallet
      return `<svg ${base}><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>`;
  }
}

export function renderReceiptStatusBadge(status: ReceiptStatus): string {
  const meta = STATUS_META[status];
  return `
    <div
      style="
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        width: 100%;
        height: 32px;
        padding: 3px 8px;
        border-radius: 6px;
        background-color: ${meta.bgColor};
        color: ${meta.textColor};
        border: 1.5px solid ${meta.borderColor};
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.03em;
        line-height: 1.05;
        text-transform: uppercase;
        box-sizing: border-box;
        white-space: nowrap;
      "
    >
      ${getStatusSvgIcon(status)}
      <span>${meta.badgeLabel}</span>
    </div>
  `;
}
