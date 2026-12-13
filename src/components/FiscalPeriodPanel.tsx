'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import type { Language } from '@/lib/i18n';

export interface FiscalPeriodItem {
  id: string;
  year: number;
  month: number;
  periodKey: string;
  status: string;
  closedAt: string | null;
  unlockReason: string | null;
  unlockRequestedAt: string | null;
  unlockedAt: string | null;
  unlockedByAdminId?: string | null;
}

export interface AdminUnlockRequestItem extends FiscalPeriodItem {
  user: {
    id: string;
    email: string;
    fullName: string;
  };
}

interface UserFiscalPeriodPanelProps {
  lang: Language;
  periods: FiscalPeriodItem[];
  onRefresh: () => Promise<void> | void;
}

interface AdminUnlockRequestsCardProps {
  lang: Language;
  requests: AdminUnlockRequestItem[];
  onRefresh: () => Promise<void> | void;
  onToast?: (msg: string) => void;
}

const MONTH_NAMES_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_NAMES_TH = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

function formatMonthLabel(year: number, month: number, lang: Language): string {
  const idx = Math.max(0, Math.min(11, month - 1));
  return lang === 'th'
    ? `${MONTH_NAMES_TH[idx]} ${year}`
    : `${MONTH_NAMES_EN[idx]} ${year}`;
}

function getDefaultYearMonth(): { year: number; month: number } {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

const userCopy = {
  en: {
    title: 'Fiscal Month-End Closing Lock (BR-08)',
    subtitle:
      'Close completed months to lock historical records against accidental edits. Only an Admin can reopen a closed month after you submit an unlock request.',
    monthLabel: 'Month',
    yearLabel: 'Year',
    closeBtn: 'Close Month-End',
    alreadyClosedHint: 'This period is locked.',
    statusOpen: 'OPEN',
    statusClosed: 'CLOSED',
    statusPending: 'UNLOCK REQUESTED',
    requestUnlockBtn: 'Request Admin Unlock',
    pendingNote: 'Pending Admin approval (entries remain locked per BR-08).',
    reopenedNote: 'Reopened by Admin',
    emptyHistory:
      'All fiscal months are currently OPEN. Select a completed month above when ready to close your books.',
    reasonPrefix: 'Reason:',
    closeModalTitle: 'Confirm Month-End Close (Double-Check)',
    closeModalWarn:
      'Closing this fiscal period will block adding, moving, cancelling, restoring, transferring, or allocating entries dated inside this month (422 PERIOD_CLOSED).',
    closeConfirmBtn: 'Confirm Close Period',
    unlockModalTitle: 'Request Admin Period Unlock',
    unlockModalDesc:
      'Explain why you need this closed month reopened. Admin sees only this reason and your email (zero wallet/balance exposure per BR-03).',
    reasonLabel: 'Unlock Reason',
    reasonPlaceholder: 'e.g. Forgot to log electricity receipt from last week',
    submitRequestBtn: 'Submit Unlock Request',
    cancel: 'Cancel',
    working: 'Processing...',
    closeSuccess: 'Fiscal period closed successfully.',
    requestSuccess: 'Unlock request submitted to Admin queue.',
  },
  th: {
    title: 'ปิดงวดบัญชีสิ้นเดือน (BR-08)',
    subtitle:
      'ปิดงวดเดือนที่สรุปยอดแล้วเพื่อป้องกันการแก้ไขย้อนหลังโดยไม่ได้ตั้งใจ หากจำเป็นต้องแก้ไขสามารถส่งคำขอให้ผู้ดูแลระบบปลดล็อกได้',
    monthLabel: 'เดือน',
    yearLabel: 'ปี (ค.ศ.)',
    closeBtn: 'ปิดงวดบัญชีสิ้นเดือน',
    alreadyClosedHint: 'งวดเดือนนี้ถูกปิดล็อกแล้ว',
    statusOpen: 'เปิดใช้งาน (OPEN)',
    statusClosed: 'ปิดงวดแล้ว (CLOSED)',
    statusPending: 'รอแอดมินปลดล็อก',
    requestUnlockBtn: 'ขอปลดล็อกงวด',
    pendingNote: 'กำลังรอแอดมินอนุมัติ (รายการในเดือนนี้ยังคงถูกล็อกตาม BR-08)',
    reopenedNote: 'ปลดล็อกโดยแอดมินแล้ว',
    emptyHistory:
      'ทุกงวดบัญชียังเปิดใช้งานอยู่ (OPEN) เลือกเดือนด้านบนเมื่อต้องการปิดงวดบัญชีสิ้นเดือน',
    reasonPrefix: 'เหตุผล:',
    closeModalTitle: 'ยืนยันการปิดงวดบัญชีสิ้นเดือน (Double-Check)',
    closeModalWarn:
      'เมื่อปิดงวดแล้ว จะไม่สามารถบันทึก ย้าย ยกเลิก กู้คืน โอนข้ามโฟลเดอร์ หรือจัดสรรเงินออมที่มีวันที่อยู่ในเดือนนี้ได้ (ระบบจะแจ้งเตือน 422 PERIOD_CLOSED)',
    closeConfirmBtn: 'ยืนยันปิดงวดเดือนนี้',
    unlockModalTitle: 'ส่งคำขอปลดล็อกงวดบัญชีถึงผู้ดูแลระบบ',
    unlockModalDesc:
      'ระบุเหตุผลที่ต้องการเปิดงวดนี้ใหม่ ผู้ดูแลระบบจะเห็นเฉพาะอีเมล เดือน และเหตุผลนี้เท่านั้น โดยไม่เห็นยอดเงินหรือรายการของคุณ (BR-03)',
    reasonLabel: 'เหตุผลในการขอปลดล็อก',
    reasonPlaceholder: 'เช่น ลืมบันทึกใบเสร็จค่าไฟช่วงปลายเดือน',
    submitRequestBtn: 'ส่งคำขอปลดล็อก',
    cancel: 'ยกเลิก',
    working: 'กำลังดำเนินการ...',
    closeSuccess: 'ปิดงวดบัญชีเรียบร้อยแล้ว',
    requestSuccess: 'ส่งคำขอปลดล็อกไปยังผู้ดูแลระบบเรียบร้อยแล้ว',
  },
};

export function UserFiscalPeriodPanel({
  lang,
  periods,
  onRefresh,
}: UserFiscalPeriodPanelProps) {
  const c = userCopy[lang];
  const initial = getDefaultYearMonth();
  const [selectedYear, setSelectedYear] = useState<number>(initial.year);
  const [selectedMonth, setSelectedMonth] = useState<number>(initial.month);
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [unlockTarget, setUnlockTarget] = useState<FiscalPeriodItem | null>(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [panelError, setPanelError] = useState('');
  const [panelNotice, setPanelNotice] = useState('');

  const selectedRecord = periods.find(
    (p) => p.year === selectedYear && p.month === selectedMonth
  );
  const isSelectedLocked = Boolean(selectedRecord && selectedRecord.status !== 'OPEN');

  const yearOptions = [initial.year - 1, initial.year, initial.year + 1];

  const handleConfirmClose = async () => {
    setSubmitting(true);
    setPanelError('');
    setPanelNotice('');
    try {
      const res = await fetch('/api/fiscal-periods/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year: selectedYear,
          month: selectedMonth,
          confirmed: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPanelError(json.error || 'Failed to close fiscal period');
        return;
      }
      setShowCloseModal(false);
      setPanelNotice(c.closeSuccess);
      await onRefresh();
    } catch {
      setPanelError('Network error while closing fiscal period');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUnlockRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockTarget) return;
    setSubmitting(true);
    setPanelError('');
    setPanelNotice('');
    try {
      const res = await fetch(`/api/fiscal-periods/${unlockTarget.id}/request-unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: unlockReason }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPanelError(json.error || 'Failed to submit unlock request');
        return;
      }
      setUnlockTarget(null);
      setUnlockReason('');
      setPanelNotice(c.requestSuccess);
      await onRefresh();
    } catch {
      setPanelError('Network error while requesting unlock');
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'CLOSED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-800 px-2.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
          <Lock className="w-3 h-3" />
          {c.statusClosed}
        </span>
      );
    }
    if (status === 'UNLOCK_REQUESTED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
          <Clock className="w-3 h-3" />
          {c.statusPending}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800 px-2.5 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300">
        <CheckCircle2 className="w-3 h-3" />
        {c.statusOpen}
      </span>
    );
  };

  return (
    <section className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm space-y-4 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-pink-500 dark:text-pink-400 shrink-0" />
            <span>{c.title}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            {c.subtitle}
          </p>
        </div>
      </div>

      {panelError && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {panelError}
        </div>
      )}

      {panelNotice && (
        <div className="inline-flex items-center gap-2 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-3.5 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{panelNotice}</span>
        </div>
      )}

      {/* Period Selector & Close Action */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-pink-50/40 dark:bg-slate-800/60 border border-pink-100/80 dark:border-slate-700/70 p-4">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            {c.monthLabel}
          </label>
          <select
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(Number(e.target.value));
              setPanelError('');
              setPanelNotice('');
            }}
            className="rounded-xl border border-pink-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-pink-400 focus:outline-none"
          >
            {(lang === 'th' ? MONTH_NAMES_TH : MONTH_NAMES_EN).map((label, idx) => (
              <option key={label} value={idx + 1}>
                {String(idx + 1).padStart(2, '0')} - {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            {c.yearLabel}
          </label>
          <select
            value={selectedYear}
            onChange={(e) => {
              setSelectedYear(Number(e.target.value));
              setPanelError('');
              setPanelNotice('');
            }}
            className="rounded-xl border border-pink-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-pink-400 focus:outline-none"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5 ml-auto flex-wrap">
          {renderStatusBadge(selectedRecord?.status || 'OPEN')}
          <button
            type="button"
            disabled={isSelectedLocked || submitting}
            onClick={() => {
              setPanelError('');
              setShowCloseModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:opacity-45 disabled:cursor-not-allowed px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-pink-200 dark:shadow-none transition"
          >
            <Lock className="w-3.5 h-3.5" />
            {c.closeBtn}
          </button>
        </div>
      </div>

      {/* Period Status List */}
      {periods.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-slate-500 py-2">
          {c.emptyHistory}
        </p>
      ) : (
        <div className="divide-y divide-pink-100/70 dark:divide-slate-800">
          {periods.map((period) => (
            <div
              key={period.id}
              className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    {formatMonthLabel(period.year, period.month, lang)}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                    ({period.periodKey})
                  </span>
                  {renderStatusBadge(period.status)}
                </div>
                {period.status === 'UNLOCK_REQUESTED' && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {c.pendingNote}
                    {period.unlockReason ? ` — ${c.reasonPrefix} "${period.unlockReason}"` : ''}
                  </p>
                )}
                {period.status === 'OPEN' && period.unlockedAt && (
                  <p className="text-[11px] text-teal-600 dark:text-teal-400">
                    {c.reopenedNote}
                  </p>
                )}
              </div>

              <div className="shrink-0">
                {period.status === 'CLOSED' && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setPanelError('');
                      setUnlockReason('');
                      setUnlockTarget(period);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    {c.requestUnlockBtn}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Double-Check Modal: Close Fiscal Period (rendered via Portal) */}
      {showCloseModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-pink-100 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center border border-rose-200/70 dark:border-rose-800 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {c.closeModalTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCloseModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/70 p-3.5 text-xs text-rose-800 dark:text-rose-200 space-y-1.5">
              <p className="font-bold">
                {formatMonthLabel(selectedYear, selectedMonth, lang)} ({selectedYear}-
                {String(selectedMonth).padStart(2, '0')})
              </p>
              <p>{c.closeModalWarn}</p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowCloseModal(false)}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmClose}
                className="rounded-2xl bg-rose-500 hover:bg-rose-600 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white shadow-sm"
              >
                {submitting ? c.working : c.closeConfirmBtn}
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* Modal: Request Admin Unlock (rendered via Portal) */}
      {unlockTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <form
              onSubmit={handleSubmitUnlockRequest}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-pink-100 dark:border-slate-800 p-6 shadow-xl space-y-4"
            >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {c.unlockModalTitle} — {unlockTarget.periodKey}
              </h3>
              <button
                type="button"
                onClick={() => setUnlockTarget(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">{c.unlockModalDesc}</p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {c.reasonLabel}
              </label>
              <textarea
                required
                minLength={3}
                rows={3}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder={c.reasonPlaceholder}
                className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:border-pink-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setUnlockTarget(null)}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {c.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting || unlockReason.trim().length < 3}
                className="rounded-2xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white shadow-sm"
              >
                {submitting ? c.working : c.submitRequestBtn}
              </button>
            </div>
          </form>
        </div>,
          document.body
        )}
    </section>
  );
}

const adminCopy = {
  en: {
    title: 'Fiscal Period Unlock Requests (BR-03 Privacy-Safe)',
    subtitle:
      'Review user requests to reopen closed months. Strictly displays user email, period, and reason — zero wallet balances or transaction data exposed.',
    pendingBadge: 'Pending',
    empty: 'No pending or recently unlocked fiscal period requests.',
    approveBtn: 'Approve Unlock',
    unlockedBadge: 'Unlocked (OPEN)',
    pendingStatus: 'Pending Approval',
    reasonLabel: 'Reason:',
    modalTitle: 'Confirm Period Unlock Approval (Double-Check)',
    modalBody:
      'Approving this request will reopen the fiscal period back to OPEN so the user can record or edit entries in this month.',
    confirmBtn: 'Confirm Approve Unlock',
    cancel: 'Cancel',
    working: 'Unlocking...',
    successToast: 'Fiscal period unlocked back to OPEN.',
  },
  th: {
    title: 'คำขอปลดล็อกงวดบัญชี (จำกัดเฉพาะข้อมูลเมตาตาม BR-03)',
    subtitle:
      'ตรวจสอบและอนุมัติคำขอเปิดงวดเดือนที่ปิดไปแล้ว แสดงเฉพาะอีเมล เดือน และเหตุผล โดยไม่เปิดเผยยอดเงินหรือรายการบัญชีส่วนตัวของผู้ใช้',
    pendingBadge: 'รอดำเนินการ',
    empty: 'ยังไม่มีคำขอปลดล็อกงวดบัญชีในขณะนี้',
    approveBtn: 'อนุมัติปลดล็อก',
    unlockedBadge: 'ปลดล็อกแล้ว (OPEN)',
    pendingStatus: 'รอแอดมินอนุมัติ',
    reasonLabel: 'เหตุผล:',
    modalTitle: 'ยืนยันการอนุมัติปลดล็อกงวดบัญชี (Double-Check)',
    modalBody:
      'เมื่ออนุมัติแล้ว งวดบัญชีนี้จะกลับสู่สถานะเปิดใช้งาน (OPEN) เพื่อให้ผู้ใช้สามารถบันทึกหรือแก้ไขรายการในเดือนนี้ได้อีกครั้ง',
    confirmBtn: 'ยืนยันอนุมัติปลดล็อก',
    cancel: 'ยกเลิก',
    working: 'กำลังปลดล็อก...',
    successToast: 'อนุมัติปลดล็อกงวดบัญชีกลับเป็น OPEN เรียบร้อยแล้ว',
  },
};

export function AdminUnlockRequestsCard({
  lang,
  requests,
  onRefresh,
  onToast,
}: AdminUnlockRequestsCardProps) {
  const c = adminCopy[lang];
  const [confirmTarget, setConfirmTarget] = useState<AdminUnlockRequestItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cardError, setCardError] = useState('');

  const pendingCount = requests.filter((r) => r.status === 'UNLOCK_REQUESTED').length;

  const handleConfirmApprove = async () => {
    if (!confirmTarget) return;
    setSubmitting(true);
    setCardError('');
    try {
      const res = await fetch(`/api/admin/fiscal-periods/${confirmTarget.id}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCardError(json.error || 'Failed to unlock fiscal period');
        return;
      }
      setConfirmTarget(null);
      if (onToast) onToast(c.successToast);
      await onRefresh();
    } catch {
      setCardError('Network error while approving unlock');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-teal-100 dark:border-slate-800 shadow-sm space-y-4 transition-colors">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>{c.title}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.subtitle}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800 px-3 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
          <Clock className="w-3.5 h-3.5" />
          {c.pendingBadge}: {pendingCount}
        </span>
      </div>

      {cardError && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {cardError}
        </div>
      )}

      {requests.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-slate-500 py-3">{c.empty}</p>
      ) : (
        <div className="divide-y divide-teal-50 dark:divide-slate-800">
          {requests.map((reqItem) => {
            const isPending = reqItem.status === 'UNLOCK_REQUESTED';
            return (
              <div
                key={reqItem.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {reqItem.user.fullName}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      ({reqItem.user.email})
                    </span>
                    <span className="rounded-full bg-pink-50 dark:bg-pink-950/40 border border-pink-200/60 dark:border-pink-800 px-2.5 py-0.5 text-[10px] font-mono font-bold text-pink-700 dark:text-pink-300">
                      {reqItem.periodKey}
                    </span>
                    {isPending ? (
                      <span className="rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        {c.pendingStatus}
                      </span>
                    ) : (
                      <span className="rounded-full bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800 px-2.5 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300">
                        {c.unlockedBadge}
                      </span>
                    )}
                  </div>
                  {reqItem.unlockReason && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">{c.reasonLabel}</span> {reqItem.unlockReason}
                    </p>
                  )}
                </div>

                {isPending && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setCardError('');
                      setConfirmTarget(reqItem);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-2xl bg-teal-500 hover:bg-teal-600 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shrink-0 transition"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    {c.approveBtn}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Double-Check Modal: Admin Unlock Approval (rendered via Portal) */}
      {confirmTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-teal-100 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center border border-teal-200/70 dark:border-teal-800 shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {c.modalTitle}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800/70 p-3.5 text-xs text-teal-900 dark:text-teal-200 space-y-1">
              <p className="font-bold">
                {confirmTarget.user.email} — {confirmTarget.periodKey}
              </p>
              {confirmTarget.unlockReason && (
                <p>
                  {c.reasonLabel} {confirmTarget.unlockReason}
                </p>
              )}
              <p className="pt-1 text-slate-600 dark:text-slate-300">{c.modalBody}</p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmTarget(null)}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmApprove}
                className="rounded-2xl bg-teal-500 hover:bg-teal-600 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white shadow-sm"
              >
                {submitting ? c.working : c.confirmBtn}
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </section>
  );
}
