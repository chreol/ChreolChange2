export interface BulkMutationFailure {
  id: string;
  error: string;
}

export interface BulkMutationResult {
  ok: number;
  failed: BulkMutationFailure[];
}

export type LoyaltyAdminStatus = 'ACTIF' | 'BLOQUE' | 'DESACTIVE';

export const LOYALTY_ADMIN_STATUS_LABEL: Record<LoyaltyAdminStatus, string> = {
  ACTIF: 'Actif',
  BLOQUE: 'Bloqué',
  DESACTIVE: 'Désactivé',
};

export function loyaltyAdminStatus(input: { blocked: boolean; active: boolean }): LoyaltyAdminStatus {
  if (input.blocked) return 'BLOQUE';
  if (!input.active) return 'DESACTIVE';
  return 'ACTIF';
}

export function loyaltyStatusFlags(status: LoyaltyAdminStatus): { blocked: boolean; active: boolean } {
  if (status === 'BLOQUE') return { blocked: true, active: true };
  if (status === 'DESACTIVE') return { blocked: false, active: false };
  return { blocked: false, active: true };
}

export function isLoyaltyAdminStatus(value: string): value is LoyaltyAdminStatus {
  return value === 'ACTIF' || value === 'BLOQUE' || value === 'DESACTIVE';
}

export async function runBulkMutations(
  ids: string[],
  worker: (id: string) => Promise<void>
): Promise<BulkMutationResult> {
  const unique = [...new Set(ids.filter(Boolean))];
  const failed: BulkMutationFailure[] = [];
  let ok = 0;
  for (const id of unique) {
    try {
      await worker(id);
      ok += 1;
    } catch (err) {
      failed.push({
        id,
        error: err instanceof Error ? err.message : 'Erreur inconnue',
      });
    }
  }
  return { ok, failed };
}

export function formatBulkMutationMessage(actionLabel: string, result: BulkMutationResult): string {
  if (!result.failed.length) {
    return `${actionLabel} : ${result.ok} enregistrement${result.ok > 1 ? 's' : ''}.`;
  }
  const details = result.failed
    .slice(0, 3)
    .map((item) => item.error)
    .join(' · ');
  const extra = result.failed.length > 3 ? ` (+${result.failed.length - 3})` : '';
  return `${actionLabel} : ${result.ok} réussi${result.ok > 1 ? 's' : ''}, ${result.failed.length} échec${
    result.failed.length > 1 ? 's' : ''
  }. ${details}${extra}`;
}

export function clientAccountHoldReason(profile: {
  is_blocked?: boolean | null;
  is_active?: boolean | null;
} | null): string | null {
  if (!profile) return null;
  if (profile.is_blocked) return 'Ce compte client est bloqué.';
  if (profile.is_active === false) return 'Ce compte client est désactivé.';
  return null;
}
