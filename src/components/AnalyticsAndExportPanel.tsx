'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  PiggyBank,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Language } from '@/lib/i18n';
import { formatBilingualLabel } from '@/lib/dashboard-helpers';
import type { AnalyticsSummaryPayload } from '@/lib/analytics-csv-helpers';

interface WalletOption {
  id: string;
  name: string;
}

interface AnalyticsAndExportPanelProps {
  lang: Language;
  wallets: WalletOption[];
  refreshKey: number;
  formatCategoryName: (name: string | null | undefined) => string;
}

function getCurrentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return getCurrentMonthValue();
  const date = new Date(Number(match[1]), Number(match[2]) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

const copy = {
  en: {
    title: 'Financial Analytics Dashboard & CSV Export (F-11)',
    subtitle:
      'Monthly cashflow comparison (MoM), daily trend chart, and category shares strictly following BR-07 (transfers & savings allocations excluded from expenses).',
    monthLabel: 'Analytics Month',
    totalIncome: 'Total Income',
    totalExpense: 'Total Expense',
    netCashflow: 'Net Cashflow',
    savingsAllocated: 'Savings Allocated',
    transferredNote: 'Transferred:',
    vsPrev: 'vs',
    noPrevBaseline: 'No prior month data',
    br07Note: 'BR-07: Transfers & savings excluded',
    dailyTrendTitle: 'Daily Cashflow Trend',
    incomeLegend: 'Income',
    expenseLegend: 'Expense',
    noDailyActivity: 'No active income or expense entries in this month yet.',
    categoryTitle: 'Expense Category Share',
    noCategoryData: 'No expense categories recorded in this month.',
    txUnit: 'tx',
    exportTitle: 'Export Transactions CSV (UTF-8 BOM Excel-Safe)',
    exportSubtitle:
      'Download your own filtered ledger with Thai UTF-8 BOM encoding and automatic CSV formula injection escape (=, +, -, @).',
    startDate: 'Start Date',
    endDate: 'End Date',
    walletFilter: 'Wallet',
    allWallets: 'All Owned Wallets',
    typeFilter: 'Type',
    allTypes: 'All Types',
    typeExpense: 'Expense',
    typeIncome: 'Income',
    typeTransferOut: 'Transfer Out',
    typeTransferIn: 'Transfer In',
    typeSavings: 'Savings Allocation',
    exportButton: 'Export CSV',
    exporting: 'Exporting...',
    exportSuccess: 'CSV exported successfully!',
    loading: 'Loading analytics...',
  },
  th: {
    title: 'สรุปวิเคราะห์การเงินรายเดือน & ส่งออก CSV (F-11)',
    subtitle:
      'เปรียบเทียบรายรับ-รายจ่ายเทียบเดือนก่อน (MoM), กราฟแนวโน้มรายวัน และสัดส่วนรายจ่ายตามหมวดหมู่ (ตามกฎ BR-07 ไม่นับการโอนและเงินออมเป็นรายจ่าย)',
    monthLabel: 'เดือนที่ต้องการวิเคราะห์',
    totalIncome: 'รายรับรวม',
    totalExpense: 'รายจ่ายรวม',
    netCashflow: 'กระแสเงินสดสุทธิ',
    savingsAllocated: 'จัดสรรเงินออม',
    transferredNote: 'โอนข้ามโฟลเดอร์:',
    vsPrev: 'เทียบ',
    noPrevBaseline: 'ไม่มีข้อมูลเดือนก่อน',
    br07Note: 'BR-07: ไม่รวมโอนข้ามโฟลเดอร์และออมเงิน',
    dailyTrendTitle: 'แนวโน้มรายรับ-รายจ่ายรายวัน',
    incomeLegend: 'รายรับ',
    expenseLegend: 'รายจ่าย',
    noDailyActivity: 'ยังไม่มีรายการรายรับหรือรายจ่ายในเดือนนี้',
    categoryTitle: 'สัดส่วนรายจ่ายแยกตามหมวดหมู่',
    noCategoryData: 'ยังไม่มีรายจ่ายแยกตามหมวดหมู่ในเดือนนี้',
    txUnit: 'รายการ',
    exportTitle: 'ส่งออกประวัติรายการเป็นไฟล์ CSV (รองรับภาษาไทยใน Excel)',
    exportSubtitle:
      'ดาวน์โหลดเฉพาะรายการของคุณพร้อม UTF-8 BOM สำหรับ Excel และป้องกัน CSV Formula Injection (=, +, -, @) อัตโนมัติ',
    startDate: 'ตั้งแต่วันที่',
    endDate: 'ถึงวันที่',
    walletFilter: 'โฟลเดอร์',
    allWallets: 'ทุกโฟลเดอร์ของฉัน',
    typeFilter: 'ประเภท',
    allTypes: 'ทุกประเภท',
    typeExpense: 'รายจ่าย',
    typeIncome: 'รายรับ',
    typeTransferOut: 'โอนออก',
    typeTransferIn: 'โอนเข้า',
    typeSavings: 'จัดสรรเงินออม',
    exportButton: 'ดาวน์โหลด CSV',
    exporting: 'กำลังส่งออก...',
    exportSuccess: 'ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว!',
    loading: 'กำลังโหลดข้อมูลวิเคราะห์...',
  },
};

export function AnalyticsAndExportPanel({
  lang,
  wallets,
  refreshKey,
  formatCategoryName,
}: AnalyticsAndExportPanelProps) {
  const c = copy[lang];
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthValue());
  const [summary, setSummary] = useState<AnalyticsSummaryPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // CSV Export filters
  const [exportStart, setExportStart] = useState('');
  const [exportEnd, setExportEnd] = useState('');
  const [exportWalletId, setExportWalletId] = useState('');
  const [exportType, setExportType] = useState('ALL');
  const [exporting, setExporting] = useState(false);
  const [exportToast, setExportToast] = useState('');

  const fetchAnalytics = useCallback(async (monthValue: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/analytics/summary?month=${encodeURIComponent(monthValue)}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to load analytics');
      }
      setSummary(data.data as AnalyticsSummaryPayload);
    } catch (err: any) {
      setError(err.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics(selectedMonth);
  }, [selectedMonth, refreshKey, fetchAnalytics]);

  const handleExportCsv = async () => {
    setExporting(true);
    setError('');
    setExportToast('');
    try {
      const params = new URLSearchParams();
      if (exportStart) params.set('startDate', exportStart);
      if (exportEnd) params.set('endDate', exportEnd);
      if (exportWalletId) params.set('walletId', exportWalletId);
      if (exportType && exportType !== 'ALL') params.set('type', exportType);

      const query = params.toString();
      const res = await fetch(`/api/transactions/export${query ? `?${query}` : ''}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error || 'Failed to export CSV');
      }

      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') || '';
      const nameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename = nameMatch ? nameMatch[1] : `candycash-transactions-${selectedMonth}.csv`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setExportToast(c.exportSuccess);
      setTimeout(() => setExportToast(''), 3500);
    } catch (err: any) {
      setError(err.message || 'Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  const formatMoney = (val: number) => {
    const absFormatted = Math.abs(val).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return val < 0 ? `-฿${absFormatted}` : `฿${absFormatted}`;
  };

  const renderDeltaBadge = (
    deltaPercent: number | null,
    prevMonth: string,
    invertColors = false
  ) => {
    if (deltaPercent === null) {
      return (
        <span className="inline-flex items-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
          {c.noPrevBaseline} ({prevMonth})
        </span>
      );
    }

    const isPositive = deltaPercent >= 0;
    const isGood = invertColors ? !isPositive : isPositive;
    const colorClass = isGood
      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200/70 dark:border-emerald-800'
      : 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-200/70 dark:border-rose-800';

    return (
      <span
        className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${colorClass}`}
      >
        {isPositive ? (
          <ArrowUpRight className="w-3 h-3" />
        ) : (
          <ArrowDownRight className="w-3 h-3" />
        )}
        {isPositive ? '+' : ''}
        {deltaPercent}% {c.vsPrev} {prevMonth}
      </span>
    );
  };

  const maxDailyValue = summary
    ? Math.max(
        1,
        ...summary.dailySeries.map((d) => Math.max(d.income, d.expense))
      )
    : 1;
  const hasDailyActivity = summary
    ? summary.dailySeries.some((d) => d.income > 0 || d.expense > 0)
    : false;

  return (
    <section className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm shadow-pink-100/40 dark:shadow-slate-950/40 space-y-5 transition-colors">
      {/* Header & Month Picker */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <span className="w-8 h-8 rounded-2xl bg-gradient-to-tr from-teal-100 to-pink-100 dark:from-teal-950/60 dark:to-pink-950/50 text-teal-600 dark:text-teal-300 flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </span>
            {c.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.subtitle}</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
            aria-label="Previous month"
            className="p-2 rounded-xl border border-pink-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-pink-50 dark:hover:bg-slate-700 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="month"
            aria-label={c.monthLabel}
            value={selectedMonth}
            onChange={(e) => {
              if (e.target.value) setSelectedMonth(e.target.value);
            }}
            className="rounded-xl border border-pink-200 dark:border-slate-700 bg-pink-50/30 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:border-pink-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
            aria-label="Next month"
            className="p-2 rounded-xl border border-pink-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-pink-50 dark:hover:bg-slate-700 transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !summary ? (
        <div className="py-8 text-center text-xs text-slate-400">{c.loading}</div>
      ) : (
        summary && (
          <>
            {/* 4 KPI Cards with MoM Deltas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Income */}
              <div className="rounded-2xl border border-teal-100 dark:border-teal-900/50 bg-teal-50/30 dark:bg-teal-950/20 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-teal-700 dark:text-teal-300">
                  <span>{c.totalIncome}</span>
                  <TrendingUp className="w-4 h-4" />
                </div>
                <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  {formatMoney(summary.totalIncome)}
                </p>
                {renderDeltaBadge(summary.incomeChangePercent, summary.previousMonth, false)}
              </div>

              {/* Expense (BR-07) */}
              <div className="rounded-2xl border border-pink-100 dark:border-pink-900/50 bg-pink-50/35 dark:bg-pink-950/20 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-pink-700 dark:text-pink-300">
                  <span>{c.totalExpense}</span>
                  <TrendingDown className="w-4 h-4" />
                </div>
                <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  {formatMoney(summary.totalExpense)}
                </p>
                <div className="space-y-1">
                  {renderDeltaBadge(summary.expenseChangePercent, summary.previousMonth, true)}
                  <p className="text-[10px] text-slate-400 dark:text-slate-500">{c.br07Note}</p>
                </div>
              </div>

              {/* Net Cashflow */}
              <div className="rounded-2xl border border-sky-100 dark:border-sky-900/50 bg-sky-50/35 dark:bg-sky-950/20 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <span>{c.netCashflow}</span>
                  <Wallet className="w-4 h-4" />
                </div>
                <p
                  className={`text-xl font-extrabold ${
                    summary.netCashflow >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {summary.netCashflow > 0 ? '+' : ''}
                  {formatMoney(summary.netCashflow)}
                </p>
                {renderDeltaBadge(
                  summary.previousMonthComparison.netCashflow.deltaPercent,
                  summary.previousMonth,
                  false
                )}
              </div>

              {/* Savings Allocated & Transferred */}
              <div className="rounded-2xl border border-purple-100 dark:border-purple-900/50 bg-purple-50/35 dark:bg-purple-950/20 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-purple-700 dark:text-purple-300">
                  <span>{c.savingsAllocated}</span>
                  <PiggyBank className="w-4 h-4" />
                </div>
                <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  {formatMoney(summary.totalSavingsAllocated)}
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {c.transferredNote} {formatMoney(summary.totalTransferred)}
                </p>
              </div>
            </div>

            {/* Daily Cashflow Trend + Category Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Daily Bar Chart */}
              <div className="lg:col-span-2 rounded-2xl border border-pink-100 dark:border-slate-800 bg-pink-50/10 dark:bg-slate-950/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {c.dailyTrendTitle} ({summary.month})
                  </h3>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-teal-400" />
                      {c.incomeLegend}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-pink-400" />
                      {c.expenseLegend}
                    </span>
                  </div>
                </div>

                {!hasDailyActivity ? (
                  <p className="text-xs text-slate-400 py-10 text-center">{c.noDailyActivity}</p>
                ) : (
                  <div className="overflow-x-auto pb-1">
                    <div className="min-w-[420px] h-36 flex items-end gap-1 pt-4 px-1">
                      {summary.dailySeries.map((pt) => {
                        const incHeight = Math.round((pt.income / maxDailyValue) * 100);
                        const expHeight = Math.round((pt.expense / maxDailyValue) * 100);
                        const showLabel = pt.day === 1 || pt.day % 5 === 0 || pt.day === summary.dailySeries.length;
                        return (
                          <div
                            key={pt.date}
                            title={`${pt.date} | ${c.incomeLegend}: ${formatMoney(pt.income)} | ${c.expenseLegend}: ${formatMoney(pt.expense)}`}
                            className="flex-1 flex flex-col items-center justify-end h-full group"
                          >
                            <div className="w-full flex-1 flex items-end justify-center gap-[1px]">
                              <div
                                className="w-1/2 max-w-[6px] rounded-t bg-teal-400/90 dark:bg-teal-400 transition-all group-hover:opacity-80"
                                style={{ height: pt.income > 0 ? `${Math.max(6, incHeight)}%` : '0%' }}
                              />
                              <div
                                className="w-1/2 max-w-[6px] rounded-t bg-pink-400/90 dark:bg-pink-400 transition-all group-hover:opacity-80"
                                style={{ height: pt.expense > 0 ? `${Math.max(6, expHeight)}%` : '0%' }}
                              />
                            </div>
                            <span className="text-[9px] text-slate-400 dark:text-slate-500 mt-1 h-3">
                              {showLabel ? pt.day : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Category Share Breakdown */}
              <div className="rounded-2xl border border-pink-100 dark:border-slate-800 bg-pink-50/10 dark:bg-slate-950/40 p-4 space-y-3">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {c.categoryTitle}
                </h3>
                {summary.categoryBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">{c.noCategoryData}</p>
                ) : (
                  <div className="space-y-2.5 max-h-40 overflow-y-auto pr-1">
                    {summary.categoryBreakdown.map((item) => (
                      <div key={item.categoryId || item.categoryName} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {formatCategoryName(item.categoryName)}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                            {formatMoney(item.amount)} ({item.sharePercent}%) · {item.transactionCount} {c.txUnit}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-pink-100/70 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-pink-400 to-teal-400"
                            style={{ width: `${Math.min(100, item.sharePercent)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )
      )}

      {/* CSV Export Toolbar */}
      <div className="rounded-2xl border border-teal-200/70 dark:border-slate-700 bg-gradient-to-r from-teal-50/50 via-white to-pink-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/80 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              {c.exportTitle}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {c.exportSubtitle}
            </p>
          </div>
          {exportToast && (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-3 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {exportToast}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {c.startDate}
            </label>
            <input
              type="date"
              value={exportStart}
              onChange={(e) => setExportStart(e.target.value)}
              className="w-full rounded-xl border border-pink-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-teal-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {c.endDate}
            </label>
            <input
              type="date"
              value={exportEnd}
              onChange={(e) => setExportEnd(e.target.value)}
              className="w-full rounded-xl border border-pink-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-teal-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {c.walletFilter}
            </label>
            <select
              value={exportWalletId}
              onChange={(e) => setExportWalletId(e.target.value)}
              className="w-full rounded-xl border border-pink-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-teal-400 focus:outline-none"
            >
              <option value="">{c.allWallets}</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {formatBilingualLabel(w.name, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {c.typeFilter}
            </label>
            <select
              value={exportType}
              onChange={(e) => setExportType(e.target.value)}
              className="w-full rounded-xl border border-pink-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-teal-400 focus:outline-none"
            >
              <option value="ALL">{c.allTypes}</option>
              <option value="EXPENSE">{c.typeExpense}</option>
              <option value="INCOME">{c.typeIncome}</option>
              <option value="TRANSFER_OUT">{c.typeTransferOut}</option>
              <option value="TRANSFER_IN">{c.typeTransferIn}</option>
              <option value="SAVINGS_ALLOCATION">{c.typeSavings}</option>
            </select>
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? c.exporting : c.exportButton}
          </button>
        </div>
      </div>
    </section>
  );
}
