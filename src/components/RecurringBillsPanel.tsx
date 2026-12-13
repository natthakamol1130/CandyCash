'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Lock,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Receipt,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { Language } from '@/lib/i18n';
import { formatBilingualLabel } from '@/lib/dashboard-helpers';
import { getTodayDateInputValue } from '@/lib/wallet-pin-helpers';
import type { RecurringBillDueStatus } from '@/lib/recurring-bill-helpers';
import {
  OverBudgetConfirmModal,
  OverBudgetPromptDetails,
} from '@/components/BudgetEnvelopesPanel';

export interface RecurringBillItem {
  id: string;
  userId: string;
  walletId: string;
  categoryId: string;
  title: string;
  amount: number;
  dueDayOfMonth: number;
  remindDaysBefore: number;
  isActive: boolean;
  lastPaidPeriod: string | null;
  periodKey: string;
  effectiveDueDay: number;
  effectiveDueDate: string;
  wasClamped: boolean;
  daysUntilDue: number;
  dueStatus: RecurringBillDueStatus;
  isPaidThisPeriod: boolean;
  wallet: {
    id: string;
    name: string;
    walletType: string;
    color: string;
    icon: string;
    balance: number;
    isArchived: boolean;
    isLocked: boolean;
    hasPin: boolean;
  };
  category: {
    id: string;
    name: string;
    type: string;
    icon: string;
  };
}

interface WalletOption {
  id: string;
  name: string;
  balance: number;
  isArchived?: boolean;
  isLocked?: boolean;
}

interface CategoryOption {
  id: string;
  name: string;
  type: 'INCOME' | 'EXPENSE';
}

interface RecurringBillsPanelProps {
  lang: Language;
  bills: RecurringBillItem[];
  wallets: WalletOption[];
  categories: CategoryOption[];
  formatCategoryName: (name: string | null | undefined) => string;
  onRefreshBills: () => Promise<void>;
  onPaymentSuccess: () => Promise<void>;
}

const copy = {
  en: {
    title: 'Recurring Bills & Monthly Due Reminder (F-10)',
    subtitle:
      'Track recurring monthly expenses with automatic shorter-month due-day clamping (31 -> 28/29/30) and one-click atomic expense posting.',
    addBill: 'Add Recurring Bill',
    empty: 'No recurring bills scheduled yet. Add rent, internet, or subscriptions to get monthly reminders.',
    dueEvery: 'Due day',
    clampedNote: 'clamped from day',
    remindLead: 'Remind',
    daysBefore: 'd before',
    dueToday: 'Due today',
    daysLeft: 'days left',
    daysOverdue: 'days overdue',
    statusPaid: 'Paid This Month',
    statusDueSoon: 'Due Soon',
    statusOverdue: 'Overdue',
    statusUpcoming: 'Upcoming',
    statusPaused: 'Paused',
    payButton: 'Mark Paid & Post Expense',
    paidDone: 'Paid',
    edit: 'Edit',
    pause: 'Pause',
    resume: 'Resume',
    delete: 'Delete',
    createTitle: 'Create Recurring Bill',
    editTitle: 'Edit Recurring Bill',
    billTitleLabel: 'Bill Title',
    billTitlePlaceholder: 'e.g. Monthly Dorm Rent, Fiber Internet',
    amountLabel: 'Amount (THB)',
    dueDayLabel: 'Due Day of Month (1-31)',
    remindLabel: 'Remind Days Before (0-31)',
    walletLabel: 'Default Spending Folder',
    categoryLabel: 'Expense Category',
    save: 'Save Bill',
    saving: 'Saving...',
    cancel: 'Cancel',
    payModalTitle: 'Confirm Recurring Bill Payment (Double-Check)',
    payModalDesc:
      'This will atomically debit the selected folder, record a real EXPENSE transaction, and mark this bill as paid for the target month.',
    payWalletLabel: 'Pay From Folder',
    payDateLabel: 'Payment Date',
    pinLabel: 'Folder PIN Required (BR-09)',
    pinPlaceholder: 'Enter 4-6 digit PIN',
    payConfirmBtn: 'Confirm & Pay Bill',
    paying: 'Paying...',
    deleteConfirmTitle: 'Delete Recurring Bill Template?',
    deleteConfirmDesc:
      'Removing this recurring bill template stops future reminders. Previously paid historical transactions remain intact.',
    deleteConfirmBtn: 'Delete Template',
    toastSaved: 'Recurring bill saved.',
    toastDeleted: 'Recurring bill template deleted.',
    toastPaused: 'Recurring bill paused.',
    toastResumed: 'Recurring bill resumed.',
    toastPaid: 'Bill paid and expense recorded!',
    noActiveWallets: 'Create an active spending folder first to schedule or pay bills.',
  },
  th: {
    title: 'บิลรายเดือนและแจ้งเตือนวันครบกำหนด (F-10)',
    subtitle:
      'จัดการค่าใช้จ่ายประจำเดือน พร้อมปรับวันครบกำหนดอัตโนมัติในเดือนที่วันไม่ถึง 31 และกดจ่ายเพื่อบันทึกรายจ่ายจริงในคลิกเดียว',
    addBill: 'เพิ่มบิลรายเดือน',
    empty: 'ยังไม่มีบิลรายเดือน เพิ่มค่าหอ ค่าเน็ต หรือค่าสมาชิกเพื่อให้ระบบช่วยเตือนก่อนครบกำหนด',
    dueEvery: 'ครบกำหนดทุกวันที่',
    clampedNote: 'ปรับจากวันที่',
    remindLead: 'เตือนล่วงหน้า',
    daysBefore: 'วัน',
    dueToday: 'ครบกำหนดวันนี้',
    daysLeft: 'วันถึงกำหนด',
    daysOverdue: 'วันเกินกำหนด',
    statusPaid: 'จ่ายเดือนนี้แล้ว',
    statusDueSoon: 'ใกล้ครบกำหนด',
    statusOverdue: 'เกินกำหนด',
    statusUpcoming: 'ยังไม่ถึงกำหนด',
    statusPaused: 'พักชั่วคราว',
    payButton: 'จ่ายบิล & บันทึกรายจ่าย',
    paidDone: 'จ่ายแล้ว',
    edit: 'แก้ไข',
    pause: 'พักไว้',
    resume: 'เปิดใช้งาน',
    delete: 'ลบ',
    createTitle: 'เพิ่มบิลรายเดือนใหม่',
    editTitle: 'แก้ไขบิลรายเดือน',
    billTitleLabel: 'ชื่อรายการบิล',
    billTitlePlaceholder: 'เช่น ค่าหอพัก, ค่าอินเทอร์เน็ต, ค่ามือถือ',
    amountLabel: 'จำนวนเงิน (บาท)',
    dueDayLabel: 'วันครบกำหนดของเดือน (1-31)',
    remindLabel: 'เตือนล่วงหน้า (0-31 วัน)',
    walletLabel: 'โฟลเดอร์หลักที่ใช้จ่าย',
    categoryLabel: 'หมวดหมู่รายจ่าย',
    save: 'บันทึกบิล',
    saving: 'กำลังบันทึก...',
    cancel: 'ยกเลิก',
    payModalTitle: 'ยืนยันการจ่ายบิลรายเดือน (Double-Check)',
    payModalDesc:
      'ระบบจะหักยอดเงินจากโฟลเดอร์ที่เลือก บันทึกรายการรายจ่ายจริง และทำเครื่องหมายว่าบิลนี้จ่ายครบแล้วสำหรับงวดเดือนดังกล่าว',
    payWalletLabel: 'ตัดยอดจากโฟลเดอร์',
    payDateLabel: 'วันที่ชำระเงิน',
    pinLabel: 'ต้องระบุรหัส PIN ของโฟลเดอร์ที่ล็อก (BR-09)',
    pinPlaceholder: 'กรอกรหัส PIN 4-6 หลัก',
    payConfirmBtn: 'ยืนยันจ่ายบิล',
    paying: 'กำลังชำระ...',
    deleteConfirmTitle: 'ยืนยันการลบเทมเพลตบิลรายเดือน?',
    deleteConfirmDesc:
      'การลบบิลจะหยุดการแจ้งเตือนในอนาคต โดยรายการรายจ่ายในอดีตที่เคยจ่ายไปแล้วจะยังคงอยู่ครบถ้วน',
    deleteConfirmBtn: 'ยืนยันลบบิล',
    toastSaved: 'บันทึกบิลรายเดือนเรียบร้อยแล้ว',
    toastDeleted: 'ลบเทมเพลตบิลรายเดือนแล้ว',
    toastPaused: 'พักการแจ้งเตือนบิลชั่วคราวแล้ว',
    toastResumed: 'เปิดใช้งานบิลรายเดือนอีกครั้งแล้ว',
    toastPaid: 'จ่ายบิลและบันทึกรายจ่ายจริงสำเร็จ!',
    noActiveWallets: 'กรุณาสร้างโฟลเดอร์เงินที่ใช้งานอยู่ก่อนเพิ่มหรือจ่ายบิล',
  },
};

export function RecurringBillsPanel({
  lang,
  bills,
  wallets,
  categories,
  formatCategoryName,
  onRefreshBills,
  onPaymentSuccess,
}: RecurringBillsPanelProps) {
  const c = copy[lang];
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const expenseCategories = categories.filter((cat) => cat.type === 'EXPENSE');

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingBill, setEditingBill] = useState<RecurringBillItem | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [dueDayInput, setDueDayInput] = useState('25');
  const [remindInput, setRemindInput] = useState('3');
  const [walletIdInput, setWalletIdInput] = useState('');
  const [categoryIdInput, setCategoryIdInput] = useState('');

  const [payTarget, setPayTarget] = useState<RecurringBillItem | null>(null);
  const [payWalletId, setPayWalletId] = useState('');
  const [payDate, setPayDate] = useState(() => getTodayDateInputValue());
  const [payPin, setPayPin] = useState('');
  const [pinRequiredFromServer, setPinRequiredFromServer] = useState(false);
  const [overBudgetPrompt, setOverBudgetPrompt] = useState<OverBudgetPromptDetails | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<RecurringBillItem | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [panelError, setPanelError] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const openCreateModal = () => {
    setPanelError('');
    setEditingBill(null);
    setTitleInput('');
    setAmountInput('');
    setDueDayInput('25');
    setRemindInput('3');
    setWalletIdInput(wallets[0]?.id || '');
    setCategoryIdInput(expenseCategories[0]?.id || '');
    setShowFormModal(true);
  };

  const openEditModal = (bill: RecurringBillItem) => {
    setPanelError('');
    setEditingBill(bill);
    setTitleInput(bill.title);
    setAmountInput(String(bill.amount));
    setDueDayInput(String(bill.dueDayOfMonth));
    setRemindInput(String(bill.remindDaysBefore));
    const fallbackWalletId =
      wallets.find((w) => w.id === bill.walletId)?.id || wallets[0]?.id || bill.walletId;
    setWalletIdInput(fallbackWalletId);
    setCategoryIdInput(bill.categoryId);
    setShowFormModal(true);
  };

  const openPayModal = (bill: RecurringBillItem) => {
    setPanelError('');
    setOverBudgetPrompt(null);
    setPinRequiredFromServer(false);
    setPayTarget(bill);
    const defaultActiveWallet =
      wallets.find((w) => w.id === bill.walletId)?.id || wallets[0]?.id || bill.walletId;
    setPayWalletId(defaultActiveWallet);
    setPayDate(getTodayDateInputValue());
    setPayPin('');
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setPanelError('');
    try {
      const payload = {
        title: titleInput.trim(),
        amount: parseFloat(amountInput),
        dueDayOfMonth: Number(dueDayInput),
        remindDaysBefore: Number(remindInput),
        walletId: walletIdInput,
        categoryId: categoryIdInput,
      };

      const url = editingBill ? `/api/recurring-bills/${editingBill.id}` : '/api/recurring-bills';
      const method = editingBill ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save recurring bill');
      }

      setShowFormModal(false);
      await onRefreshBills();
      showToast(c.toastSaved);
    } catch (err: any) {
      setPanelError(err.message || 'Failed to save recurring bill');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (bill: RecurringBillItem) => {
    setSubmitting(true);
    setPanelError('');
    try {
      const res = await fetch(`/api/recurring-bills/${bill.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !bill.isActive }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update bill status');
      }
      await onRefreshBills();
      showToast(bill.isActive ? c.toastPaused : c.toastResumed);
    } catch (err: any) {
      setPanelError(err.message || 'Failed to update bill');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBill = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    setPanelError('');
    try {
      const res = await fetch(`/api/recurring-bills/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete recurring bill');
      }
      setDeleteTarget(null);
      await onRefreshBills();
      showToast(c.toastDeleted);
    } catch (err: any) {
      setPanelError(err.message || 'Failed to delete recurring bill');
    } finally {
      setSubmitting(false);
    }
  };

  const submitPayBill = async (overBudgetConfirmed = false) => {
    if (!payTarget) return;
    setSubmitting(true);
    setPanelError('');
    try {
      const res = await fetch(`/api/recurring-bills/${payTarget.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmed: true,
          walletId: payWalletId || payTarget.walletId,
          ...(payPin.trim() ? { pin: payPin.trim() } : {}),
          ...(payDate ? { transactionDate: new Date(`${payDate}T12:00:00+07:00`).toISOString() } : {}),
          ...(overBudgetConfirmed ? { overBudgetConfirmed: true } : {}),
        }),
      });
      const data = await res.json();

      if (res.status === 409 && data.code === 'OVER_BUDGET_CONFIRMATION_REQUIRED' && data.details) {
        setOverBudgetPrompt(data.details as OverBudgetPromptDetails);
        return;
      }

      if (res.status === 403 && data.code === 'FOLDER_LOCKED_PIN_REQUIRED') {
        setPinRequiredFromServer(true);
      }

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to pay recurring bill');
      }

      setOverBudgetPrompt(null);
      setPinRequiredFromServer(false);
      setPayTarget(null);
      setPayPin('');
      await onPaymentSuccess();
      showToast(c.toastPaid);
    } catch (err: any) {
      setPanelError(err.message || 'Failed to pay recurring bill');
    } finally {
      setSubmitting(false);
    }
  };

  const dueSoonCount = bills.filter((b) => b.dueStatus === 'DUE_SOON').length;
  const overdueCount = bills.filter((b) => b.dueStatus === 'OVERDUE').length;
  const paidCount = bills.filter((b) => b.dueStatus === 'PAID').length;

  const selectedPayWallet = wallets.find((w) => w.id === payWalletId);
  const isSelectedPayWalletLocked = Boolean(
    selectedPayWallet?.isLocked ||
      (payTarget && payWalletId === payTarget.walletId && payTarget.wallet.isLocked) ||
      pinRequiredFromServer
  );

  const renderStatusBadge = (bill: RecurringBillItem) => {
    switch (bill.dueStatus) {
      case 'PAID':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-3 h-3" />
            {c.statusPaid}
          </span>
        );
      case 'DUE_SOON':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
            <CalendarClock className="w-3 h-3" />
            {c.statusDueSoon} ·{' '}
            {bill.daysUntilDue === 0 ? c.dueToday : `${bill.daysUntilDue} ${c.daysLeft}`}
          </span>
        );
      case 'OVERDUE':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-3 h-3" />
            {c.statusOverdue} · {Math.abs(bill.daysUntilDue)} {c.daysOverdue}
          </span>
        );
      case 'PAUSED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-400">
            <PauseCircle className="w-3 h-3" />
            {c.statusPaused}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
            <CalendarClock className="w-3 h-3" />
            {c.statusUpcoming} · {bill.daysUntilDue} {c.daysLeft}
          </span>
        );
    }
  };

  return (
    <section className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm shadow-pink-100/40 dark:shadow-slate-950/40 space-y-4 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <span className="w-8 h-8 rounded-2xl bg-gradient-to-tr from-pink-100 to-amber-100 dark:from-pink-950/50 dark:to-amber-950/50 text-pink-600 dark:text-pink-300 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </span>
            {c.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {overdueCount > 0 && (
            <span className="rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300">
              {c.statusOverdue}: {overdueCount}
            </span>
          )}
          {dueSoonCount > 0 && (
            <span className="rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
              {c.statusDueSoon}: {dueSoonCount}
            </span>
          )}
          {paidCount > 0 && (
            <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              {c.statusPaid}: {paidCount}
            </span>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            disabled={wallets.length === 0 || expenseCategories.length === 0}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-pink-400 to-rose-400 dark:from-pink-500 dark:to-teal-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {c.addBill}
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 px-3.5 py-2 text-xs font-medium text-teal-700 dark:text-teal-300 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {panelError && !showFormModal && !payTarget && !deleteTarget && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{panelError}</span>
        </div>
      )}

      {wallets.length === 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400">{c.noActiveWallets}</p>
      )}

      {bills.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-950/30 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {c.empty}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {bills.map((bill) => (
            <div
              key={bill.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                bill.isActive
                  ? 'border-pink-100 dark:border-slate-800 bg-pink-50/15 dark:bg-slate-950/40'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 opacity-80'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 truncate">
                      {formatBilingualLabel(bill.title, lang)}
                    </h3>
                    <p className="text-lg font-extrabold text-pink-600 dark:text-pink-400 mt-0.5">
                      ฿{bill.amount.toLocaleString(locale, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  {renderStatusBadge(bill)}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="rounded-full bg-white dark:bg-slate-800 border border-pink-100 dark:border-slate-700 px-2 py-0.5 font-medium">
                    {formatCategoryName(bill.category.name)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-800 border border-pink-100 dark:border-slate-700 px-2 py-0.5 font-medium">
                    {bill.wallet.isLocked && <Lock className="w-2.5 h-2.5 text-amber-500" />}
                    {formatBilingualLabel(bill.wallet.name, lang)}
                  </span>
                  <span className="rounded-full bg-white dark:bg-slate-800 border border-pink-100 dark:border-slate-700 px-2 py-0.5 font-medium">
                    {c.dueEvery} {bill.effectiveDueDay} ({bill.effectiveDueDate})
                    {bill.wasClamped ? ` · ${c.clampedNote} ${bill.dueDayOfMonth}` : ''}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">
                    {c.remindLead} {bill.remindDaysBefore} {c.daysBefore}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-pink-100/70 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!bill.isActive || bill.isPaidThisPeriod || submitting || wallets.length === 0}
                  onClick={() => openPayModal(bill)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    bill.isPaidThisPeriod
                      ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 cursor-default'
                      : 'bg-pink-500 hover:bg-pink-600 text-white shadow-sm disabled:opacity-45'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  {bill.isPaidThisPeriod ? `${c.paidDone} (${bill.lastPaidPeriod})` : c.payButton}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(bill)}
                    disabled={submitting}
                    title={bill.isActive ? c.pause : c.resume}
                    className="p-1.5 rounded-xl text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition"
                  >
                    {bill.isActive ? (
                      <PauseCircle className="w-4 h-4" />
                    ) : (
                      <PlayCircle className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(bill)}
                    title={c.edit}
                    className="p-1.5 rounded-xl text-slate-500 hover:text-pink-600 dark:hover:text-pink-400 hover:bg-pink-50 dark:hover:bg-pink-950/40 transition"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPanelError('');
                      setDeleteTarget(bill);
                    }}
                    title={c.delete}
                    className="p-1.5 rounded-xl text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal (rendered via Portal to escape backdrop-blur stacking context) */}
      {showFormModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-pink-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                {editingBill ? c.editTitle : c.createTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {panelError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {panelError}
              </div>
            )}

            <form onSubmit={handleSaveBill} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.billTitleLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder={c.billTitlePlaceholder}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {c.amountLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {c.dueDayLabel}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={dueDayInput}
                    onChange={(e) => setDueDayInput(e.target.value)}
                    className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.remindLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  max="31"
                  required
                  value={remindInput}
                  onChange={(e) => setRemindInput(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.walletLabel}
                </label>
                <select
                  required
                  value={walletIdInput}
                  onChange={(e) => setWalletIdInput(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {formatBilingualLabel(w.name, lang)} (฿
                      {Number(w.balance).toLocaleString(locale, { minimumFractionDigits: 2 })})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.categoryLabel}
                </label>
                <select
                  required
                  value={categoryIdInput}
                  onChange={(e) => setCategoryIdInput(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                >
                  {expenseCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {formatCategoryName(cat.name)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {c.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !titleInput.trim() || Number(amountInput) <= 0}
                  className="rounded-2xl bg-pink-500 hover:bg-pink-600 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50"
                >
                  {submitting ? c.saving : c.save}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* Mark Paid & Post Expense Double-Check Modal (rendered via Portal) */}
      {payTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-pink-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  {c.payModalTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{c.payModalDesc}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPayTarget(null);
                  setOverBudgetPrompt(null);
                }}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-pink-50/60 dark:bg-slate-800/70 border border-pink-100 dark:border-slate-700 p-3.5 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">{c.billTitleLabel}</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  {formatBilingualLabel(payTarget.title, lang)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">{c.amountLabel}</span>
                <span className="font-extrabold text-pink-600 dark:text-pink-400">
                  ฿{payTarget.amount.toLocaleString(locale, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">{c.categoryLabel}</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {formatCategoryName(payTarget.category.name)}
                </span>
              </div>
            </div>

            {panelError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{panelError}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.payWalletLabel}
                </label>
                <select
                  value={payWalletId}
                  onChange={(e) => {
                    setPayWalletId(e.target.value);
                    setPayPin('');
                    setPinRequiredFromServer(false);
                    setPanelError('');
                  }}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {formatBilingualLabel(w.name, lang)} (฿
                      {Number(w.balance).toLocaleString(locale, { minimumFractionDigits: 2 })})
                      {w.isLocked ? (lang === 'th' ? ' [ล็อก PIN]' : ' [PIN Locked]') : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {c.payDateLabel}
                </label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
                />
              </div>

              {isSelectedPayWalletLocked && (
                <div>
                  <label className="block text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    {c.pinLabel}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={payPin}
                    onChange={(e) => setPayPin(e.target.value.replace(/\D/g, ''))}
                    placeholder={c.pinPlaceholder}
                    className="w-full rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setPayTarget(null);
                  setOverBudgetPrompt(null);
                  setPinRequiredFromServer(false);
                }}
                className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitPayBill(false)}
                className="rounded-2xl bg-pink-500 hover:bg-pink-600 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50"
              >
                {submitting ? c.paying : c.payConfirmBtn}
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* Shared F-07 Over-Budget Confirmation Modal */}
      {overBudgetPrompt && (
        <OverBudgetConfirmModal
          lang={lang}
          details={overBudgetPrompt}
          submitting={submitting}
          error={panelError}
          formatCategoryName={formatCategoryName}
          onCancel={() => setOverBudgetPrompt(null)}
          onConfirm={() => submitPayBill(true)}
        />
      )}

      {/* Delete Confirmation Modal (rendered via Portal) */}
      {deleteTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-rose-200 dark:border-rose-900 space-y-4">
              <h3 className="text-base font-bold text-rose-700 dark:text-rose-300">
                {c.deleteConfirmTitle}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">{c.deleteConfirmDesc}</p>
              {panelError && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {panelError}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setDeleteTarget(null)}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {c.cancel}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDeleteBill}
                  className="rounded-2xl bg-rose-500 hover:bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50"
                >
                  {c.deleteConfirmBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
