'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  WalletCards,
} from 'lucide-react';
import { Language, translations } from '@/lib/i18n';
import type { EnvelopeStatus } from '@/lib/envelope-helpers';

export interface BudgetEnvelopeItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  monthlyLimit: number;
  alertThresholdPercent: number;
  spentThisMonth: number;
  remainingAmount: number;
  usagePercent: number;
  status: EnvelopeStatus;
}

export interface OverBudgetPromptDetails {
  envelopeId: string;
  categoryName: string;
  monthlyLimit: number;
  currentSpent: number;
  projectedSpent: number;
  overByAmount: number;
}

interface ExpenseCategoryOption {
  id: string;
  name: string;
  type: 'INCOME' | 'EXPENSE';
}

interface BudgetEnvelopesPanelProps {
  lang: Language;
  month: string;
  envelopes: BudgetEnvelopeItem[];
  categories: ExpenseCategoryOption[];
  formatCategoryName: (name: string | null | undefined) => string;
  onRefresh: () => Promise<void>;
}

export function BudgetEnvelopesPanel({
  lang,
  month,
  envelopes,
  categories,
  formatCategoryName,
  onRefresh,
}: BudgetEnvelopesPanelProps) {
  const t = translations[lang];
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const expenseCategories = categories.filter((c) => c.type === 'EXPENSE');
  const usedCategoryIds = new Set(envelopes.map((e) => e.categoryId));
  const availableCategories = expenseCategories.filter((c) => !usedCategoryIds.has(c.id));

  const [showModal, setShowModal] = useState(false);
  const [editingEnvelope, setEditingEnvelope] = useState<BudgetEnvelopeItem | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [limitInput, setLimitInput] = useState('3000');
  const [thresholdInput, setThresholdInput] = useState('80');
  const [submitting, setSubmitting] = useState(false);
  const [panelError, setPanelError] = useState('');
  const [toast, setToast] = useState('');

  const showToastMessage = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const openCreateModal = () => {
    setPanelError('');
    setEditingEnvelope(null);
    setSelectedCategoryId(availableCategories[0]?.id || '');
    setLimitInput('3000');
    setThresholdInput('80');
    setShowModal(true);
  };

  const openEditModal = (env: BudgetEnvelopeItem) => {
    setPanelError('');
    setEditingEnvelope(env);
    setSelectedCategoryId(env.categoryId);
    setLimitInput(String(env.monthlyLimit));
    setThresholdInput(String(env.alertThresholdPercent));
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setPanelError('');

    try {
      const monthlyLimit = parseFloat(limitInput);
      const alertThresholdPercent = parseFloat(thresholdInput);

      const url = editingEnvelope ? `/api/envelopes/${editingEnvelope.id}` : '/api/envelopes';
      const method = editingEnvelope ? 'PATCH' : 'POST';
      const payload = editingEnvelope
        ? { monthlyLimit, alertThresholdPercent }
        : { categoryId: selectedCategoryId, monthlyLimit, alertThresholdPercent };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save budget envelope');
      }

      setShowModal(false);
      setEditingEnvelope(null);
      await onRefresh();
      showToastMessage(t.envelopeSavedToast);
    } catch (err: any) {
      setPanelError(err.message || 'Failed to save budget envelope');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (envId: string) => {
    setPanelError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/envelopes/${envId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete budget envelope');
      }
      await onRefresh();
      showToastMessage(t.envelopeDeletedToast);
    } catch (err: any) {
      setPanelError(err.message || 'Failed to delete budget envelope');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusStyle = (status: EnvelopeStatus) => {
    switch (status) {
      case 'EXCEEDED':
        return {
          badge:
            'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
          bar: 'bg-gradient-to-r from-rose-500 to-red-500',
          label: t.envelopeStatusExceeded,
        };
      case 'WARNING':
        return {
          badge:
            'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
          bar: 'bg-gradient-to-r from-amber-400 to-orange-400',
          label: t.envelopeStatusWarning,
        };
      default:
        return {
          badge:
            'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
          bar: 'bg-gradient-to-r from-emerald-400 to-teal-400',
          label: t.envelopeStatusSafe,
        };
    }
  };

  return (
    <section className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm shadow-pink-100/40 dark:shadow-slate-950/40 space-y-4 transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-pink-100 dark:bg-pink-950/50 text-pink-500 dark:text-pink-400 flex items-center justify-center">
            <WalletCards className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              {t.envelopesTitle} ({envelopes.length})
              {month && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-pink-50 dark:bg-slate-800 text-pink-600 dark:text-pink-300 border border-pink-200/60 dark:border-slate-700">
                  {month}
                </span>
              )}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          disabled={availableCategories.length === 0}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-pink-400 to-rose-300 dark:from-pink-500 dark:to-teal-500 hover:from-pink-500 hover:to-rose-400 px-3.5 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-40 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          {t.addEnvelopeButton}
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {panelError && !showModal && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {panelError}
        </div>
      )}

      {envelopes.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-6 border border-dashed border-pink-200/70 dark:border-slate-800 rounded-2xl">
          {t.envelopesEmpty}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {envelopes.map((env) => {
            const style = getStatusStyle(env.status);
            const isOver = env.remainingAmount < 0;
            return (
              <div
                key={env.id}
                className="rounded-2xl bg-pink-50/30 dark:bg-slate-800/60 border border-pink-100/80 dark:border-slate-700/80 p-4 space-y-2.5 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                      {formatCategoryName(env.categoryName)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      ฿{env.spentThisMonth.toLocaleString(locale, { minimumFractionDigits: 2 })} / ฿
                      {env.monthlyLimit.toLocaleString(locale, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${style.badge}`}
                    >
                      {style.label} ({env.usagePercent}%)
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditModal(env)}
                      title={t.edit}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-pink-600 dark:hover:text-pink-400 hover:bg-pink-100/60 dark:hover:bg-slate-700 transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDelete(env.id)}
                      title={t.delete}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 3-Tier Status Progress Bar */}
                <div className="h-2.5 w-full rounded-full bg-white dark:bg-slate-900 overflow-hidden border border-pink-100/60 dark:border-slate-700">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${style.bar}`}
                    style={{ width: `${Math.min(100, Math.max(0, env.usagePercent))}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      isOver
                        ? 'font-semibold text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {isOver ? t.envelopeOverByLabel : t.envelopeRemainingLabel}{' '}
                    ฿{Math.abs(env.remainingAmount).toLocaleString(locale, { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">
                    {lang === 'th'
                      ? `เตือนเมื่อถึง ≥ ${env.alertThresholdPercent}%`
                      : `Alert ≥ ${env.alertThresholdPercent}%`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Envelope Modal (rendered via Portal) */}
      {showModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 p-6 shadow-2xl border border-pink-100 dark:border-slate-800 space-y-4">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              {editingEnvelope ? t.editEnvelopeTitle : t.createEnvelopeTitle}
            </h3>

            {panelError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {panelError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t.categoryLabel}
                </label>
                {editingEnvelope ? (
                  <div className="rounded-2xl border border-pink-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 font-medium">
                    {formatCategoryName(editingEnvelope.categoryName)}
                  </div>
                ) : (
                  <select
                    value={selectedCategoryId}
                    onChange={(e) => setSelectedCategoryId(e.target.value)}
                    required
                    className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 focus:outline-none"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {formatCategoryName(cat.name)}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t.envelopeLimitLabel}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t.envelopeThresholdLabel}
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  required
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-2xl bg-pink-400 dark:bg-pink-500 px-4 py-2 text-xs font-semibold text-white hover:bg-pink-500 disabled:opacity-50"
                >
                  {submitting ? t.loading : t.save}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}
    </section>
  );
}

interface OverBudgetConfirmModalProps {
  lang: Language;
  details: OverBudgetPromptDetails;
  submitting: boolean;
  error?: string;
  formatCategoryName: (name: string | null | undefined) => string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function OverBudgetConfirmModal({
  lang,
  details,
  submitting,
  error,
  formatCategoryName,
  onCancel,
  onConfirm,
}: OverBudgetConfirmModalProps) {
  const t = translations[lang];
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const modalContent = (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-slate-900/95 p-6 shadow-2xl border border-rose-200 dark:border-rose-900 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-rose-700 dark:text-rose-300">
              {t.overBudgetModalTitle}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {t.overBudgetModalDesc}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/60 p-4 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t.category}:</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">
              {formatCategoryName(details.categoryName)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t.overBudgetLimit}</span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              ฿{details.monthlyLimit.toLocaleString(locale, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">{t.overBudgetCurrentSpent}</span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              ฿{details.currentSpent.toLocaleString(locale, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex justify-between border-t border-rose-200/60 dark:border-rose-900/50 pt-2">
            <span className="text-slate-600 dark:text-slate-300 font-semibold">{t.overBudgetProjected}</span>
            <span className="font-bold text-rose-600 dark:text-rose-400">
              ฿{details.projectedSpent.toLocaleString(locale, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-rose-700 dark:text-rose-300 font-semibold">{t.overBudgetExcess}</span>
            <span className="font-bold text-rose-700 dark:text-rose-300">
              +฿{details.overByAmount.toLocaleString(locale, { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="rounded-2xl bg-rose-500 hover:bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50"
          >
            {submitting ? t.recordingButton : t.overBudgetConfirmButton}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
