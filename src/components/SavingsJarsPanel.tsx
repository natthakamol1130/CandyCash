'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PiggyBank,
  Plus,
  Sparkles,
  CheckCircle2,
  Pencil,
  Trash2,
  Lock,
  AlertTriangle,
  Calendar,
  TrendingUp,
  X,
} from 'lucide-react';
import type { Language } from '@/lib/i18n';
import { formatBilingualLabel } from '@/lib/dashboard-helpers';
import {
  simulateDailySavingsDays,
  PredictorStatus,
} from '@/lib/savings-jar-helpers';

export interface SavingsJarItem {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  isCompleted: boolean;
  remainingAmount: number;
  progressPercent: number;
  averageDailySavings: number;
  predictorStatus: PredictorStatus;
  estimatedDaysToTarget: number | null;
  projectedCompletionDate: string | null;
  requiredDailySavings: number | null;
}

export interface SavingsWalletRef {
  id: string;
  name: string;
  balance: number;
  isArchived: boolean;
  isLocked?: boolean;
  hasPin?: boolean;
}

interface SavingsJarsPanelProps {
  lang: Language;
  jars: SavingsJarItem[];
  wallets: SavingsWalletRef[];
  onRefreshJars: () => Promise<void> | void;
  onAllocationSuccess: () => Promise<void> | void;
}

const copy = {
  en: {
    sectionTitle: 'Savings Goal Jars & Target Predictor',
    totalSaved: 'Total Saved:',
    newJar: 'New Goal Jar',
    empty: 'No savings goal jars yet. Create one to start saving without inflating monthly expenses (BR-07).',
    completedBadge: 'Completed',
    inProgressBadge: 'In Progress',
    savedLabel: 'Saved',
    targetLabel: 'Target',
    remainingLabel: 'Remaining:',
    allocateBtn: 'Allocate Funds',
    predictorTitle: 'Target Predictor',
    goalReached: 'Goal reached! You hit 100% of this savings target.',
    pacePrefix: 'Current pace:',
    perDay: '/ day',
    etaPrefix: 'Est. completion:',
    daysUnit: 'days',
    requiredRate: 'Needed for target date:',
    noPaceHint: 'Make your first allocation or try a daily saving rate below:',
    simPlaceholder: 'Daily THB',
    simResult: 'Est.',
    createTitle: 'Create Savings Goal Jar',
    editTitle: 'Edit Savings Goal Jar',
    nameLabel: 'Goal Name',
    namePlaceholder: 'e.g. Japan Trip, Emergency Fund',
    targetAmountLabel: 'Target Amount (THB)',
    targetDateLabel: 'Target Date (optional)',
    save: 'Save Goal',
    saving: 'Saving...',
    cancel: 'Cancel',
    allocateTitle: 'Allocate Funds to Goal Jar',
    allocateSubtitle: 'Allocations debit your wallet atomically and do NOT count as monthly expenses (BR-07).',
    sourceFolder: 'Source Folder',
    amountLabel: 'Amount to Allocate (THB)',
    noteLabel: 'Note (optional)',
    notePlaceholder: 'e.g. Weekly savings boost',
    pinLabel: 'Source Folder PIN (Locked)',
    pinPlaceholder: 'Enter 4-6 digit PIN',
    balancePreview: 'Source Balance Preview:',
    overdraftWarn: 'Insufficient balance in selected folder (BR-02).',
    confirmAllocate: 'Confirm Allocation',
    allocating: 'Allocating...',
    deleteTitle: 'Confirm Delete Savings Jar (Double-Check)',
    deleteDesc: 'This jar already holds saved progress. Historical SAVINGS_ALLOCATION entries will remain in your ledger.',
    confirmDelete: 'Confirm Delete',
    deleting: 'Deleting...',
    lockedTag: 'Locked',
    noActiveWallets: 'Create an active folder first before allocating funds.',
  },
  th: {
    sectionTitle: 'กระปุกออมเงินตามเป้าหมาย & คาดการณ์วันครบเป้า',
    totalSaved: 'ยอดออมรวม:',
    newJar: 'สร้างกระปุกออมเงิน',
    empty: 'ยังไม่มีกระปุกออมเงิน กดสร้างเป้าหมายเพื่อเริ่มเก็บออมโดยไม่นับรวมเป็นรายจ่ายสิ้นเปลือง (BR-07)',
    completedBadge: 'ครบเป้าหมายแล้ว',
    inProgressBadge: 'กำลังสะสม',
    savedLabel: 'ออมแล้ว',
    targetLabel: 'เป้าหมาย',
    remainingLabel: 'เหลืออีก:',
    allocateBtn: 'หยอดกระปุก',
    predictorTitle: 'ตัวคาดการณ์วันครบเป้า',
    goalReached: 'ยินดีด้วย! ออมเงินครบ 100% ของเป้าหมายนี้แล้ว',
    pacePrefix: 'อัตราออมเฉลี่ย:',
    perDay: '/ วัน',
    etaPrefix: 'คาดว่าจะครบใน:',
    daysUnit: 'วัน',
    requiredRate: 'ต้องออมให้ได้ตามกำหนด:',
    noPaceHint: 'เริ่มหยอดกระปุกครั้งแรก หรือทดลองกรอกยอดออมต่อวันด้านล่าง:',
    simPlaceholder: 'บาท/วัน',
    simResult: 'ประมาณ',
    createTitle: 'สร้างกระปุกออมเงินใหม่',
    editTitle: 'แก้ไขกระปุกออมเงิน',
    nameLabel: 'ชื่อเป้าหมายการออม',
    namePlaceholder: 'เช่น ทริปญี่ปุ่น, กองทุนฉุกเฉิน',
    targetAmountLabel: 'ยอดเป้าหมาย (บาท)',
    targetDateLabel: 'วันที่ตั้งเป้า (ไม่บังคับ)',
    save: 'บันทึกเป้าหมาย',
    saving: 'กำลังบันทึก...',
    cancel: 'ยกเลิก',
    allocateTitle: 'หยอดเงินเข้ากระปุกออมเงิน',
    allocateSubtitle: 'หักเงินจากโฟลเดอร์แบบ Atomic โดยไม่นับรวมเป็นรายจ่ายในงบรายเดือน (BR-07)',
    sourceFolder: 'โฟลเดอร์ต้นทาง',
    amountLabel: 'จำนวนเงินที่ต้องการออม (บาท)',
    noteLabel: 'บันทึกช่วยจำ (ไม่บังคับ)',
    notePlaceholder: 'เช่น ออมประจำสัปดาห์',
    pinLabel: 'รหัส PIN โฟลเดอร์ต้นทาง (โฟลเดอร์ถูกล็อก)',
    pinPlaceholder: 'กรอกรหัส PIN 4-6 หลัก',
    balancePreview: 'ตัวอย่างยอดคงเหลือต้นทาง:',
    overdraftWarn: 'ยอดเงินในโฟลเดอร์ที่เลือกไม่เพียงพอ (BR-02)',
    confirmAllocate: 'ยืนยันหยอดกระปุก',
    allocating: 'กำลังหยอดกระปุก...',
    deleteTitle: 'ยืนยันการลบกระปุกออมเงิน (Double-Check)',
    deleteDesc: 'กระปุกนี้มียอดเงินสะสมอยู่แล้ว รายการประวัติ SAVINGS_ALLOCATION เดิมจะยังคงถูกเก็บไว้ในระบบ',
    confirmDelete: 'ยืนยันลบกระปุก',
    deleting: 'กำลังลบ...',
    lockedTag: 'ล็อก PIN',
    noActiveWallets: 'ต้องมีโฟลเดอร์ที่ใช้งานอยู่อย่างน้อย 1 ใบเพื่อหยอดกระปุก',
  },
};

export function SavingsJarsPanel({
  lang,
  jars,
  wallets,
  onRefreshJars,
  onAllocationSuccess,
}: SavingsJarsPanelProps) {
  const c = copy[lang];
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const activeWallets = wallets.filter((w) => !w.isArchived);

  // Create/Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingJar, setEditingJar] = useState<SavingsJarItem | null>(null);
  const [jarName, setJarName] = useState('');
  const [jarTargetAmount, setJarTargetAmount] = useState('');
  const [jarTargetDate, setJarTargetDate] = useState('');

  // Allocate modal state
  const [allocJar, setAllocJar] = useState<SavingsJarItem | null>(null);
  const [allocWalletId, setAllocWalletId] = useState('');
  const [allocAmount, setAllocAmount] = useState('');
  const [allocNote, setAllocNote] = useState('');
  const [allocPin, setAllocPin] = useState('');

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<SavingsJarItem | null>(null);

  // Daily simulator per jar ID
  const [simDailyByJar, setSimDailyByJar] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const totalSaved = jars.reduce((sum, j) => sum + Number(j.currentAmount), 0);

  const openCreateModal = () => {
    setError('');
    setEditingJar(null);
    setJarName('');
    setJarTargetAmount('');
    setJarTargetDate('');
    setFormOpen(true);
  };

  const openEditModal = (jar: SavingsJarItem) => {
    setError('');
    setEditingJar(jar);
    setJarName(jar.name);
    setJarTargetAmount(String(jar.targetAmount));
    setJarTargetDate(jar.targetDate ? jar.targetDate.slice(0, 10) : '');
    setFormOpen(true);
  };

  const openAllocateModal = (jar: SavingsJarItem) => {
    setError('');
    setAllocJar(jar);
    setAllocWalletId(activeWallets[0]?.id ?? '');
    setAllocAmount('');
    setAllocNote('');
    setAllocPin('');
  };

  const handleSaveJar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name: jarName.trim(),
        targetAmount: Number(jarTargetAmount),
        targetDate: jarTargetDate ? jarTargetDate : null,
      };
      const url = editingJar ? `/api/savings-jars/${editingJar.id}` : '/api/savings-jars';
      const method = editingJar ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save savings jar');
      }
      setFormOpen(false);
      await onRefreshJars();
    } catch (err: any) {
      setError(err.message || 'Failed to save savings jar');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAllocateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocJar) return;
    setSubmitting(true);
    setError('');
    try {
      const selectedWallet = activeWallets.find((w) => w.id === allocWalletId);
      const res = await fetch(`/api/savings-jars/${allocJar.id}/allocate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletId: allocWalletId,
          amount: Number(allocAmount),
          note: allocNote.trim() || undefined,
          ...(selectedWallet?.isLocked ? { pin: allocPin.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Allocation failed');
      }
      setAllocJar(null);
      await onAllocationSuccess();
    } catch (err: any) {
      setError(err.message || 'Allocation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteJar = async (jar: SavingsJarItem, confirmed: boolean) => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/savings-jars/${jar.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete jar');
      }
      setDeleteTarget(null);
      await onRefreshJars();
    } catch (err: any) {
      setError(err.message || 'Failed to delete jar');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedAllocWallet = activeWallets.find((w) => w.id === allocWalletId);
  const numericAllocAmount = parseFloat(allocAmount || '0');
  const allocBalanceAfter =
    selectedAllocWallet && numericAllocAmount > 0
      ? Number((selectedAllocWallet.balance - numericAllocAmount).toFixed(2))
      : null;
  const isAllocOverdraft = allocBalanceAfter !== null && allocBalanceAfter < 0;
  const isAllocDisabled =
    submitting ||
    !selectedAllocWallet ||
    !Number.isFinite(numericAllocAmount) ||
    numericAllocAmount <= 0 ||
    isAllocOverdraft ||
    (Boolean(selectedAllocWallet.isLocked) && allocPin.trim().length < 4);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <PiggyBank className="w-5 h-5 text-violet-500" />
            {c.sectionTitle} ({jars.length})
          </h2>
          {jars.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {c.totalSaved}{' '}
              <strong className="text-violet-600 dark:text-violet-400">
                ฿{totalSaved.toLocaleString(locale, { minimumFractionDigits: 2 })}
              </strong>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 px-3.5 py-2 text-xs font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 transition shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          {c.newJar}
        </button>
      </div>

      {jars.length === 0 ? (
        <div className="rounded-3xl bg-white/80 dark:bg-slate-900/60 border border-dashed border-violet-200 dark:border-slate-800 p-8 text-center text-slate-500 dark:text-slate-400 text-sm">
          {c.empty}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {jars.map((jar) => {
            const simInput = simDailyByJar[jar.id] ?? '';
            const simDays =
              simInput.trim() !== ''
                ? simulateDailySavingsDays(jar.remainingAmount, parseFloat(simInput))
                : null;

            return (
              <div
                key={jar.id}
                className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-5 border border-violet-100 dark:border-slate-800 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-slate-800 dark:text-slate-100 truncate">
                          {formatBilingualLabel(jar.name, lang)}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            jar.isCompleted
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800'
                          }`}
                        >
                          {jar.isCompleted && <CheckCircle2 className="w-3 h-3" />}
                          {jar.isCompleted ? c.completedBadge : c.inProgressBadge}
                        </span>
                      </div>
                      {jar.targetDate && (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {new Date(jar.targetDate).toLocaleDateString(locale)}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(jar)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          if (jar.currentAmount > 0) {
                            setDeleteTarget(jar);
                          } else {
                            handleDeleteJar(jar, true);
                          }
                        }}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        ฿{jar.currentAmount.toLocaleString(locale, { minimumFractionDigits: 2 })}
                        <span className="font-normal text-slate-400">
                          {' '}
                          / ฿{jar.targetAmount.toLocaleString(locale, { minimumFractionDigits: 2 })}
                        </span>
                      </span>
                      <span className="font-bold text-violet-600 dark:text-violet-400">
                        {jar.progressPercent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-violet-50 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          jar.isCompleted
                            ? 'bg-gradient-to-r from-emerald-400 to-teal-400'
                            : 'bg-gradient-to-r from-pink-400 to-violet-500'
                        }`}
                        style={{ width: `${Math.min(100, jar.progressPercent)}%` }}
                      />
                    </div>
                    {!jar.isCompleted && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {c.remainingLabel} ฿
                        {jar.remainingAmount.toLocaleString(locale, { minimumFractionDigits: 2 })}
                      </p>
                    )}
                  </div>

                  {/* Target Predictor box */}
                  <div className="rounded-2xl bg-violet-50/60 dark:bg-slate-800/70 border border-violet-100 dark:border-slate-700/70 p-3 text-xs space-y-1.5">
                    <p className="font-semibold text-violet-800 dark:text-violet-300 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5" />
                      {c.predictorTitle}
                    </p>
                    {jar.predictorStatus === 'COMPLETED' ? (
                      <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                        {c.goalReached}
                      </p>
                    ) : jar.predictorStatus === 'ON_TRACK' ? (
                      <div className="space-y-1 text-slate-600 dark:text-slate-300">
                        <p>
                          {c.pacePrefix}{' '}
                          <strong>
                            ฿{jar.averageDailySavings.toLocaleString(locale, { minimumFractionDigits: 2 })}{' '}
                            {c.perDay}
                          </strong>
                        </p>
                        <p>
                          {c.etaPrefix}{' '}
                          <strong>
                            {jar.estimatedDaysToTarget} {c.daysUnit}
                          </strong>
                          {jar.projectedCompletionDate && (
                            <span className="text-slate-400">
                              {' '}
                              ({new Date(jar.projectedCompletionDate).toLocaleDateString(locale)})
                            </span>
                          )}
                        </p>
                        {jar.requiredDailySavings !== null && (
                          <p>
                            {c.requiredRate}{' '}
                            <strong className="text-pink-600 dark:text-pink-400">
                              ฿{jar.requiredDailySavings.toLocaleString(locale, { minimumFractionDigits: 2 })}{' '}
                              {c.perDay}
                            </strong>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5 text-slate-600 dark:text-slate-300">
                        <p>{c.noPaceHint}</p>
                        {jar.requiredDailySavings !== null && (
                          <p>
                            {c.requiredRate}{' '}
                            <strong className="text-pink-600 dark:text-pink-400">
                              ฿{jar.requiredDailySavings.toLocaleString(locale, { minimumFractionDigits: 2 })}{' '}
                              {c.perDay}
                            </strong>
                          </p>
                        )}
                        <div className="flex items-center gap-2 pt-0.5">
                          <input
                            type="number"
                            min="1"
                            step="10"
                            value={simInput}
                            onChange={(e) =>
                              setSimDailyByJar((prev) => ({ ...prev, [jar.id]: e.target.value }))
                            }
                            placeholder={c.simPlaceholder}
                            className="w-28 rounded-xl border border-violet-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-100 focus:border-violet-400 focus:outline-none"
                          />
                          {simDays !== null && (
                            <span className="font-semibold text-violet-700 dark:text-violet-300">
                              {c.simResult} {simDays} {c.daysUnit}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={activeWallets.length === 0}
                  onClick={() => openAllocateModal(jar)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-pink-500 to-violet-500 hover:from-pink-600 hover:to-violet-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 shadow-sm transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {c.allocateBtn}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Jar Modal (rendered via Portal) */}
      {formOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl border border-violet-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                {editingJar ? c.editTitle : c.createTitle}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}
            <form onSubmit={handleSaveJar} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.nameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={jarName}
                  onChange={(e) => setJarName(e.target.value)}
                  placeholder={c.namePlaceholder}
                  className="w-full rounded-2xl border border-violet-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-violet-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.targetAmountLabel}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={jarTargetAmount}
                  onChange={(e) => setJarTargetAmount(e.target.value)}
                  placeholder="10000"
                  className="w-full rounded-2xl border border-violet-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-violet-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.targetDateLabel}
                </label>
                <input
                  type="date"
                  value={jarTargetDate}
                  onChange={(e) => setJarTargetDate(e.target.value)}
                  className="w-full rounded-2xl border border-violet-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-violet-400 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {c.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !jarName.trim() || Number(jarTargetAmount) <= 0}
                  className="rounded-2xl bg-violet-500 hover:bg-violet-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {submitting ? c.saving : c.save}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* Allocate Funds Modal (rendered via Portal) */}
      {allocJar &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl border border-violet-100 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  {c.allocateTitle}: {formatBilingualLabel(allocJar.name, lang)}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {c.allocateSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllocJar(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}
            {activeWallets.length === 0 ? (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 p-4 text-xs text-amber-800 dark:text-amber-200">
                {c.noActiveWallets}
              </div>
            ) : (
              <form onSubmit={handleAllocateSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {c.sourceFolder}
                  </label>
                  <select
                    value={allocWalletId}
                    onChange={(e) => {
                      setError('');
                      setAllocPin('');
                      setAllocWalletId(e.target.value);
                    }}
                    className="w-full rounded-2xl border border-violet-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-violet-400 focus:outline-none"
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
                    {c.amountLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={allocAmount}
                    onChange={(e) => {
                      setError('');
                      setAllocAmount(e.target.value);
                    }}
                    placeholder="500.00"
                    className="w-full rounded-2xl border border-violet-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-violet-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {c.noteLabel}
                  </label>
                  <input
                    type="text"
                    value={allocNote}
                    onChange={(e) => setAllocNote(e.target.value)}
                    placeholder={c.notePlaceholder}
                    className="w-full rounded-2xl border border-violet-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-violet-400 focus:outline-none"
                  />
                </div>
                {selectedAllocWallet?.isLocked && (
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
                      value={allocPin}
                      onChange={(e) => {
                        setError('');
                        setAllocPin(e.target.value);
                      }}
                      placeholder={c.pinPlaceholder}
                      className="w-full rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                )}
                {selectedAllocWallet && allocBalanceAfter !== null && (
                  <div
                    className={`rounded-2xl p-3 text-xs space-y-1 border ${
                      isAllocOverdraft
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        : 'bg-violet-50/70 dark:bg-slate-800 border-violet-200 dark:border-slate-700 text-violet-900 dark:text-slate-200'
                    }`}
                  >
                    <p>
                      <strong>{c.balancePreview}</strong> ฿{selectedAllocWallet.balance.toFixed(2)}{' '}
                      &rarr; ฿{allocBalanceAfter.toFixed(2)}
                    </p>
                    {isAllocOverdraft && (
                      <p className="font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {c.overdraftWarn}
                      </p>
                    )}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAllocJar(null)}
                    className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {c.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={isAllocDisabled}
                    className="rounded-2xl bg-violet-500 hover:bg-violet-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {submitting ? c.allocating : c.confirmAllocate}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>,
          document.body
        )}

      {/* Delete Jar Double-Check Modal (rendered via Portal) */}
      {deleteTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl border border-rose-100 dark:border-slate-800 space-y-4">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              {c.deleteTitle}
            </h3>
            {error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <strong>{formatBilingualLabel(deleteTarget.name, lang)}</strong> (฿
              {deleteTarget.currentAmount.toLocaleString(locale, { minimumFractionDigits: 2 })}) —{' '}
              {c.deleteDesc}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDeleteJar(deleteTarget, true)}
                className="rounded-2xl bg-rose-500 hover:bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {submitting ? c.deleting : c.confirmDelete}
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </section>
  );
}
