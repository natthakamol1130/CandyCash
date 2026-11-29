export type SanitizedWallet<T extends Record<string, any>> = Omit<T, 'pinHash'> & {
  isLocked: boolean;
  hasPin: boolean;
};

/**
 * Strips sensitive `pinHash` from any Wallet record before returning across service/API boundaries (BR-09, NFR-03).
 * Exposes safe boolean flags `isLocked` and `hasPin` instead.
 */
export function sanitizeWallet<T extends Record<string, any> | null | undefined>(
  wallet: T
): T extends Record<string, any> ? SanitizedWallet<T> : T {
  if (!wallet || typeof wallet !== 'object') {
    return wallet as any;
  }

  const { pinHash, ...rest } = wallet;
  return {
    ...rest,
    isLocked: Boolean(wallet.isLocked),
    hasPin: Boolean(pinHash),
  } as any;
}

export type SanitizedTransaction<T extends Record<string, any>> = Omit<
  T,
  'wallet' | 'targetWallet'
> &
  ('wallet' extends keyof T
    ? {
        wallet: T['wallet'] extends Record<string, any>
          ? SanitizedWallet<T['wallet']>
          : T['wallet'];
      }
    : {}) &
  ('targetWallet' extends keyof T
    ? {
        targetWallet: T['targetWallet'] extends Record<string, any>
          ? SanitizedWallet<T['targetWallet']>
          : T['targetWallet'];
      }
    : {});

/**
 * Sanitizes nested `wallet` and `targetWallet` relations on Transaction payloads
 * so `/api/transactions` and `/api/trash` never leak `pinHash`.
 */
export function sanitizeTransactionWithWallet<
  T extends Record<string, any> | null | undefined,
>(tx: T): T extends Record<string, any> ? SanitizedTransaction<T> : T {
  if (!tx || typeof tx !== 'object') {
    return tx as any;
  }

  const copy: Record<string, any> = { ...tx };
  if ('wallet' in copy && copy.wallet) {
    copy.wallet = sanitizeWallet(copy.wallet);
  }
  if ('targetWallet' in copy && copy.targetWallet) {
    copy.targetWallet = sanitizeWallet(copy.targetWallet);
  }
  return copy as any;
}
