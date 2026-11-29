'use client';

import { useState, useEffect } from 'react';
import { ArrowLeftRight, Lock, AlertTriangle, X } from 'lucide-react';
import type { Language } from '@/lib/i18n';
import { computeTransferPreview, formatBilingualLabel } from '@/lib/dashboard-helpers';

export interface TransferWalletOption {
  id: string;
  name: string;
  balance: number;
  isArchived: boolean;
  isLocked?: boolean;
  hasPin?: boolean;
}

interface TransferModalProps {
  open: boolean;
  wallets: TransferWalletOption[];
  lang: Language;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

const copy = {
  en: {
    title: 'Inter-Wallet Transfer (Atomic)',
    subtitle: 'Move funds between two of your folders. Transfers do not count as monthly expenses (BR-07).',
    fromLabel: 'Source Folder',
    toLabel: 'Destination Folder',
    amountLabel: 'Transfer Amount (THB)',
    noteLabel: 'Note (optional)',
    notePlaceholder: 'e.g. Move budget to daily cash',
    pinLabel: 'Source Folder PIN (Required — Folder Locked)',
    pinPlaceholder: 'Enter 4-6 digit PIN',
    previewTitle: 'Balance Preview (Before -> After)',
    overdraftWarning: 'Warning: Transfer amount exceeds source folder balance (BR-02).',
    cancel: 'Cancel',
    submit: 'Confirm Transfer',
    submitting: 'Transferring...',
    needTwoFolders: 'You need at least 2 active folders to make a transfer.',
    lockedTag: 'Locked',
  },
  th: {
    title: 'โอนเงินข้ามโฟลเดอร์ (Atomic Transfer)',
    subtitle: 'ย้ายเงินระหว่างโฟลเดอร์ของตนเอง การโอนเงินไม่นับรวมเป็นรายจ่ายรายเดือน (BR-07)',
    fromLabel: 'โฟลเดอร์ต้นทาง',
    toLabel: 'โฟลเดอร์ปลายทาง',
    amountLabel: 'จำนวนเงินที่โอน (บาท)',
    noteLabel: 'บันทึกช่วยจำ (ไม่บังคับ)',
    notePlaceholder: 'เช่น ย้ายเงินไปกระเป๋าใช้จ่ายรายวัน',
    pinLabel: 'รหัส PIN โฟลเดอร์ต้นทาง (โฟลเดอร์นี้ถูกล็อกอยู่)',
    pinPlaceholder: 'กรอกรหัส PIN 4-6 หลัก',
    previewTitle: 'ตัวอย่างยอดคงเหลือ (ก่อน -> หลังโอน)',
    overdraftWarning: 'คำเตือน: จำนวนเงินที่โอนเกินกว่ายอดคงเหลือในโฟลเดอร์ต้นทาง (BR-02)',
    cancel: 'ยกเลิก',
    submit: 'ยืนยันการโอนเงิน',
    submitting: 'กำลังโอนเงิน...',
    needTwoFolders: 'ต้องมีโฟลเดอร์ที่ใช้งานอยู่อย่างน้อย 2 ใบเพื่อโอนเงินข้ามโฟลเดอร์',
    lockedTag: 'ล็อก PIN',
  },
};

export default function TransferModal({
  open,
  wallets,
  lang,
  onClose,
  onSuccess,
}: TransferModalProps) {
  const activeWallets = wallets.filter((w) => !w.isArchived);
  const [fromWalletId, setFromWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const c = copy[lang];

  useEffect(() => {
    if (!open) return;
    setError('');
    setAmount('');
    setNote('');
    setPin('');
    if (activeWallets.length >= 2) {
      setFromWalletId(activeWallets[0].id);
      setToWalletId(activeWallets[1].id);
    } else if (activeWallets.length === 1) {
      setFromWalletId(activeWallets[0].id);
      setToWalletId('');
    } else {
      setFromWalletId('');
      setToWalletId('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const sourceWallet = activeWallets.find((w) => w.id === fromWalletId);
  const targetOptions = activeWallets.filter((w) => w.id !== fromWalletId);
  const targetWallet = targetOptions.find((w) => w.id === toWalletId) ?? targetOptions[0];
  const effectiveToId = targetWallet?.id ?? '';

  const numericAmount = parseFloat(amount || '0');
  const preview =
    sourceWallet && targetWallet && numericAmount > 0
      ? computeTransferPreview(sourceWallet.balance, targetWallet.balance, numericAmount)
      : null;

  const isSourceLocked = Boolean(sourceWallet?.isLocked);
  const isAmountInvalid = !Number.isFinite(numericAmount) || numericAmount <= 0;
  const isSubmitDisabled =
    submitting ||
    activeWallets.length < 2 ||
    !sourceWallet ||
    !effectiveToId ||
    isAmountInvalid ||
    Boolean(preview?.isOverdraft) ||
    (isSourceLocked && pin.trim().length < 4);

  const handleSourceChange = (nextFromId: string) => {
    setError('');
    setPin('');
    setFromWalletId(nextFromId);
    if (nextFromId === toWalletId) {
      const nextTarget = activeWallets.find((w) => w.id !== nextFromId);
      setToWalletId(nextTarget?.id ?? '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitDisabled) return;

    setSubmitting(true);
    setError('');

    try {
      const res = await fetch('/api/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromWalletId,
          toWalletId: effectiveToId,
          amount: numericAmount,
          note: note.trim() || undefined,
          ...(isSourceLocked ? { pin: pin.trim() } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Transfer failed');
      }

      await onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Transfer failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl shadow-teal-500/15 dark:shadow-none border border-teal-100 dark:border-slate-800 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-teal-500" />
              {c.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{c.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {activeWallets.length < 2 ? (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 text-xs text-amber-800 dark:text-amber-200">
            {c.needTwoFolders}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {c.fromLabel}
              </label>
              <select
                value={fromWalletId}
                onChange={(e) => handleSourceChange(e.target.value)}
                className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-teal-400 focus:outline-none"
              >
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {formatBilingualLabel(w.name, lang)} (฿{w.balance.toFixed(2)})
                    {w.isLocked ? ` [${c.lockedTag}]` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {c.toLabel}
              </label>
              <select
                value={effectiveToId}
                onChange={(e) => {
                  setError('');
                  setToWalletId(e.target.value);
                }}
                className="w-full rounded-2xl border border-teal-200 dark:border-slate-700 bg-teal-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-teal-400 focus:outline-none"
              >
                {targetOptions.map((w) => (
                  <option key={w.id} value={w.id}>
                    {formatBilingualLabel(w.name, lang)} (฿{w.balance.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {c.amountLabel}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => {
                  setError('');
                  setAmount(e.target.value);
                }}
                placeholder="0.00"
                className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-teal-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {c.noteLabel}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={c.notePlaceholder}
                className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-teal-400 focus:outline-none"
              />
            </div>

            {isSourceLocked && (
              <div>
                <label className="block text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  {c.pinLabel}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={pin}
                  onChange={(e) => {
                    setError('');
                    setPin(e.target.value);
                  }}
                  placeholder={c.pinPlaceholder}
                  className="w-full rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            )}

            {sourceWallet && targetWallet && preview && (
              <div
                className={`rounded-2xl p-3 text-xs space-y-1 border ${
                  preview.isOverdraft
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                    : 'bg-teal-50/70 dark:bg-slate-800 border-teal-200/70 dark:border-slate-700 text-teal-900 dark:text-slate-200'
                }`}
              >
                <p className="font-semibold">{c.previewTitle}</p>
                <p>
                  <strong>{formatBilingualLabel(sourceWallet.name, lang)}:</strong> ฿
                  {sourceWallet.balance.toFixed(2)} &rarr; ฿{preview.sourceAfter.toFixed(2)}
                </p>
                <p>
                  <strong>{formatBilingualLabel(targetWallet.name, lang)}:</strong> ฿
                  {targetWallet.balance.toFixed(2)} &rarr; ฿{preview.targetAfter.toFixed(2)}
                </p>
                {preview.isOverdraft && (
                  <p className="font-semibold text-rose-600 dark:text-rose-400 pt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {c.overdraftWarning}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {c.cancel}
              </button>
              <button
                type="submit"
                disabled={isSubmitDisabled}
                className="rounded-2xl bg-teal-500 hover:bg-teal-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 shadow-sm shadow-teal-200 dark:shadow-none transition"
              >
                {submitting ? c.submitting : c.submit}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
