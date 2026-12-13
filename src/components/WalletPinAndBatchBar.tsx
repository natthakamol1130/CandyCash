'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Lock,
  RotateCcw,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { Language, translations } from '@/lib/i18n';
import { formatBilingualLabel } from '@/lib/dashboard-helpers';
import {
  computeBatchArchiveSummary,
  formatWalletTypeLabel,
} from '@/lib/wallet-pin-helpers';

export interface PinBatchWalletItem {
  id: string;
  name: string;
  walletType: 'CASH' | 'BANK' | 'EWALLET' | 'POCKET';
  color: string;
  icon: string;
  balance: number;
  isArchived: boolean;
  isLocked?: boolean;
  hasPin?: boolean;
}

interface WalletPinAndBatchBarProps {
  lang: Language;
  activeWallets: PinBatchWalletItem[];
  archivedWallets: PinBatchWalletItem[];
  selectMode: boolean;
  selectedWalletIds: string[];
  pinTargetWallet: PinBatchWalletItem | null;
  onToggleSelectMode: () => void;
  onClearSelection: () => void;
  onClosePinModal: () => void;
  onRefreshAll: () => Promise<void>;
}

export function WalletPinAndBatchBar({
  lang,
  activeWallets,
  archivedWallets,
  selectMode,
  selectedWalletIds,
  pinTargetWallet,
  onToggleSelectMode,
  onClearSelection,
  onClosePinModal,
  onRefreshAll,
}: WalletPinAndBatchBarProps) {
  const t = translations[lang];
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const [showBatchModal, setShowBatchModal] = useState(false);
  const [showArchivedDrawer, setShowArchivedDrawer] = useState(false);
  const [unarchiveTarget, setUnarchiveTarget] = useState<PinBatchWalletItem | null>(null);

  const [pinInput, setPinInput] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');
  const [toast, setToast] = useState('');

  const batchSummary = computeBatchArchiveSummary(activeWallets, selectedWalletIds);

  const showSuccessToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const handleConfirmPinAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTargetWallet) return;
    setSubmitting(true);
    setLocalError('');

    try {
      const isUnlocking = Boolean(pinTargetWallet.isLocked);
      const endpoint = isUnlocking
        ? `/api/wallets/${pinTargetWallet.id}/unlock`
        : `/api/wallets/${pinTargetWallet.id}/pin`;

      const payload = isUnlocking
        ? { pin: pinInput }
        : {
            pin: pinInput,
            ...(pinTargetWallet.hasPin && pinTargetWallet.isLocked ? { currentPin: currentPinInput } : {}),
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update wallet PIN');
      }

      setPinInput('');
      setCurrentPinInput('');
      onClosePinModal();
      await onRefreshAll();
      showSuccessToast(
        isUnlocking
          ? lang === 'th'
            ? 'ปลดล็อกโฟลเดอร์เรียบร้อยแล้ว!'
            : 'Folder unlocked successfully!'
          : lang === 'th'
            ? 'ตั้งรหัส PIN ล็อกโฟลเดอร์เรียบร้อยแล้ว!'
            : 'Folder locked with PIN!'
      );
    } catch (err: any) {
      setLocalError(err.message || 'PIN operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmBatchArchive = async () => {
    if (selectedWalletIds.length === 0) return;
    setSubmitting(true);
    setLocalError('');

    try {
      const res = await fetch('/api/wallets/batch-archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletIds: selectedWalletIds,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to batch archive folders');
      }

      setShowBatchModal(false);
      onClearSelection();
      await onRefreshAll();
      showSuccessToast(
        lang === 'th'
          ? `เก็บเข้ากรุเรียบร้อยแล้ว ${data.data.archivedCount} โฟลเดอร์`
          : `Archived ${data.data.archivedCount} folders successfully!`
      );
    } catch (err: any) {
      setLocalError(err.message || 'Batch archive failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmUnarchive = async () => {
    if (!unarchiveTarget) return;
    setSubmitting(true);
    setLocalError('');

    try {
      const res = await fetch(`/api/wallets/${unarchiveTarget.id}/unarchive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to restore archived folder');
      }

      setUnarchiveTarget(null);
      await onRefreshAll();
      showSuccessToast(
        lang === 'th' ? 'กู้คืนโฟลเดอร์กลับมาใช้งานแล้ว!' : 'Folder restored to active wallets!'
      );
    } catch (err: any) {
      setLocalError(err.message || 'Restore failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {toast && (
        <div
          role="status"
          className="inline-flex items-center gap-2 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-3.5 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300 shadow-sm"
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Multi-Select Sticky Action Bar (BR-10) */}
      {selectMode && (
        <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
            <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>
              {batchSummary.archivedCount} {t.selectedCountLabel} (฿
              {batchSummary.totalArchivedBalance.toLocaleString(locale, { minimumFractionDigits: 2 })})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleSelectMode}
              className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800"
            >
              {t.exitSelectButton}
            </button>
            <button
              type="button"
              disabled={selectedWalletIds.length === 0}
              onClick={() => {
                setLocalError('');
                setShowBatchModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm disabled:opacity-40 transition"
            >
              <Archive className="w-3.5 h-3.5" />
              {t.archiveSelectedButton} ({selectedWalletIds.length})
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Archived Folders Drawer (BR-10 Reversible Unarchive) */}
      <div className="rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-pink-100/80 dark:border-slate-800 overflow-hidden transition-colors">
        <button
          type="button"
          onClick={() => setShowArchivedDrawer((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-pink-50/40 dark:hover:bg-slate-800/50 transition"
        >
          <span className="inline-flex items-center gap-2">
            <Archive className="w-4 h-4 text-amber-500" />
            {t.archivedFoldersTitle} ({archivedWallets.length})
          </span>
          {showArchivedDrawer ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showArchivedDrawer && (
          <div className="border-t border-pink-50 dark:border-slate-800 p-4">
            {archivedWallets.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-2">
                {t.archivedFoldersEmpty}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {archivedWallets.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate flex items-center gap-1.5">
                        {formatBilingualLabel(w.name, lang)}
                        {w.isLocked && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatWalletTypeLabel(w.walletType, lang)} • ฿
                        {Number(w.balance).toLocaleString(locale, { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLocalError('');
                        setUnarchiveTarget(w);
                      }}
                      className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-2.5 py-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {t.restoreFolderButton}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* PIN Lock / Unlock Modal (BR-09, rendered via Portal) */}
      {pinTargetWallet &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 p-6 shadow-2xl border border-pink-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                {pinTargetWallet.isLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  {pinTargetWallet.isLocked ? t.pinUnlockModalTitle : t.pinLockModalTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatBilingualLabel(pinTargetWallet.name, lang)}
                </p>
              </div>
            </div>

            {!pinTargetWallet.isLocked && (
              <p className="text-xs text-slate-500 dark:text-slate-400 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 rounded-2xl p-3">
                {t.pinLockHint}
              </p>
            )}

            {localError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {localError}
              </div>
            )}

            <form onSubmit={handleConfirmPinAction} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t.pinInputLabel}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  minLength={4}
                  maxLength={6}
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={t.pinPlaceholder}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm tracking-widest focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPinInput('');
                    setCurrentPinInput('');
                    setLocalError('');
                    onClosePinModal();
                  }}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting || pinInput.length < 4}
                  className="rounded-2xl bg-amber-500 hover:bg-amber-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {submitting
                    ? t.loading
                    : pinTargetWallet.isLocked
                      ? t.unlockPinButton
                      : t.lockWithPinButton}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* Double-Check Itemized Batch Archive Modal (BR-10, rendered via Portal) */}
      {showBatchModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 p-6 shadow-2xl border border-amber-200 dark:border-amber-900 space-y-4">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              {t.batchArchiveModalTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.batchArchiveModalDesc}</p>

            <div className="rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 p-3.5 space-y-2 max-h-52 overflow-y-auto">
              {batchSummary.selectedWallets.map((w) => (
                <div key={w.id} className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {formatBilingualLabel(w.name, lang)}
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    ฿{Number(w.balance).toLocaleString(locale, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              ))}
              <div className="border-t border-amber-200/80 dark:border-amber-800 pt-2 flex justify-between text-xs font-bold text-amber-800 dark:text-amber-200">
                <span>{t.batchArchiveTotalLabel}</span>
                <span>
                  ฿{batchSummary.totalArchivedBalance.toLocaleString(locale, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {localError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {localError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowBatchModal(false)}
                className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmBatchArchive}
                className="rounded-2xl bg-amber-500 hover:bg-amber-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {submitting ? t.archivingButton : t.confirmBatchArchiveButton}
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* Double-Check Reversible Unarchive Modal (BR-10, rendered via Portal) */}
      {unarchiveTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 dark:bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 p-6 shadow-2xl border border-teal-200 dark:border-teal-900 space-y-4">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              {t.unarchiveModalTitle}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.unarchiveModalDesc}</p>
            <div className="rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800 p-3.5 text-xs flex justify-between">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {formatBilingualLabel(unarchiveTarget.name, lang)}
              </span>
              <span className="font-bold text-teal-700 dark:text-teal-300">
                ฿{Number(unarchiveTarget.balance).toLocaleString(locale, { minimumFractionDigits: 2 })}
              </span>
            </div>

            {localError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {localError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setUnarchiveTarget(null)}
                className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmUnarchive}
                className="rounded-2xl bg-teal-500 hover:bg-teal-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {submitting ? t.loading : t.confirmUnarchiveButton}
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
