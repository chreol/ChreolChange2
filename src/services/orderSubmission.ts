import { Err, Ok, type Result } from 'oxide.ts';
import { z } from 'zod';
import {
  createClientOrder,
  getStoredClientProfile,
  type ClientOrder,
  type ClientOrderService,
} from '@/services/clientOrders';

const OrderSubmissionSchema = z.object({
  direction: z.enum(['EUR_TO_CFA', 'CFA_TO_EUR']),
  serviceType: z.enum(['MM_ENVOI', 'MM_RETRAIT', 'VIREMENT', 'PAYPAL']),
  clientName: z.string().trim().min(1, 'Nom requis'),
  clientPhone: z.string().trim().min(4, 'Téléphone requis'),
  clientEmail: z.string().email().optional().or(z.literal('')),
  country: z.string().optional(),
  operatorName: z.string().optional(),
  beneficiaryName: z.string().optional(),
  beneficiaryContact: z.string().optional(),
  amountSent: z.number().positive(),
  currencySent: z.string().min(1),
  commissionEur: z.number().min(0),
  netReceive: z.number().positive(),
  currencyReceive: z.string().min(1),
  notes: z.string().optional(),
});

export type OrderSubmissionInput = z.infer<typeof OrderSubmissionSchema>;

/**
 * Mappe un mode de paiement/retrait UI vers le type de service `client_orders`.
 */
export function mapPaymentToServiceType(
  payment: string | null | undefined,
  direction: 'EUR_TO_CFA' | 'CFA_TO_EUR',
): ClientOrderService {
  if (payment === 'paypal') return 'PAYPAL';
  if (payment === 'bank' || payment === 'iris' || payment === 'zen') return 'VIREMENT';
  return direction === 'EUR_TO_CFA' ? 'MM_ENVOI' : 'MM_RETRAIT';
}

/**
 * Valide et enregistre la commande en base de données (Supabase `client_orders`)
 * afin d'obtenir un `order_number` unique avant l'envoi sur WhatsApp.
 */
export async function submitOrderWithNumber(
  rawInput: OrderSubmissionInput,
): Promise<Result<ClientOrder, string>> {
  const parsed = OrderSubmissionSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Données de commande invalides.';
    return Err(firstIssue);
  }

  const input = parsed.data;
  const profile = getStoredClientProfile();

  try {
    const order = await createClientOrder({
      clientId: profile?.id ?? null,
      clientName: profile?.full_name || input.clientName,
      clientPhone: profile?.phone || input.clientPhone,
      clientEmail: profile?.email || input.clientEmail || undefined,
      direction: input.direction,
      serviceType: input.serviceType,
      country: input.country,
      operatorName: input.operatorName,
      beneficiaryName: input.beneficiaryName,
      beneficiaryContact: input.beneficiaryContact,
      amountSent: input.amountSent,
      currencySent: input.currencySent,
      commissionEur: input.commissionEur,
      netReceive: input.netReceive,
      currencyReceive: input.currencyReceive,
      notes: input.notes,
    });
    return Ok(order);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur lors de la création de la commande.';
    return Err(message);
  }
}

/**
 * Génère un bandeau HTML compact affichant le numéro de commande créé et le lien de suivi.
 */
export function formatOrderCreatedBannerHtml(order: ClientOrder): string {
  const safeNum = order.order_number.replace(/[<>&"]/g, '');
  const trackUrl = `commande.html?order=${encodeURIComponent(order.order_number)}`;
  return `
    <div class="mt-4 rounded-2xl border border-emerald-400/50 bg-emerald-950/90 text-emerald-50 p-4 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="space-y-0.5">
        <div class="text-sm font-extrabold text-emerald-300">✅ Commande enregistrée : <span class="font-mono tracking-wide">${safeNum}</span></div>
        <p class="text-xs text-emerald-100/80">Votre numéro de commande a été joint automatiquement au message WhatsApp.</p>
      </div>
      <a href="${trackUrl}" class="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs whitespace-nowrap transition-colors">
        🔍 Suivre ma commande
      </a>
    </div>
  `;
}
