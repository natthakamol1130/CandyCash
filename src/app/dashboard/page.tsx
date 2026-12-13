'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Archive,
  CreditCard,
  FolderOpen,
  LogOut,
  PiggyBank,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Utensils,
  Wallet as WalletIcon,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ReceiptText,
  Trash2,
  RotateCcw,
  Search,
  Sparkles,
  TrendingDown,
  CheckCircle2,
  Lock,
  Unlock,
  CheckSquare,
} from 'lucide-react';
import { Language, translations } from '@/lib/i18n';
import {
  resolveActiveWalletId,
  computeMovePreview,
  computeCancelPreview,
  parseTemplateBudget,
  formatBilingualLabel,
  isSingleLegProtectedType,
  formatTransferAmountSign,
} from '@/lib/dashboard-helpers';
import TransferModal from '@/components/TransferModal';
import { isWithin7Days } from '@/lib/lifecycle-policy';
import {
  CORE_SYSTEM_CATEGORY_IDS,
  CORE_BUDGET_TEMPLATE_IDS,
  parseTemplateRules,
  validateTemplateRatios,
} from '@/lib/envelope-helpers';
import {
  BudgetEnvelopesPanel,
  BudgetEnvelopeItem,
  OverBudgetConfirmModal,
  OverBudgetPromptDetails,
} from '@/components/BudgetEnvelopesPanel';
import { WalletPinAndBatchBar } from '@/components/WalletPinAndBatchBar';
import {
  formatWalletTypeLabel,
  getTodayDateInputValue,
  isValidTransactionAmountInput,
} from '@/lib/wallet-pin-helpers';
import { SavingsJarsPanel, SavingsJarItem } from '@/components/SavingsJarsPanel';
import { RecurringBillsPanel, RecurringBillItem } from '@/components/RecurringBillsPanel';
import { AnalyticsAndExportPanel } from '@/components/AnalyticsAndExportPanel';
import {
  UserFiscalPeriodPanel,
  AdminUnlockRequestsCard,
  FiscalPeriodItem,
  AdminUnlockRequestItem,
} from '@/components/FiscalPeriodPanel';
import {
  CandyIcon,
  LollipopIcon,
  SparkleIcon,
  BonbonIcon,
  LanguageToggle,
  ThemeToggle,
  ThemeMode,
  GlitterOverlay,
} from '@/components/CandyIcons';

interface UserSession {
  userId: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
}

interface WalletItem {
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

interface CategoryItem {
  id: string;
  name: string;
  type: 'INCOME' | 'EXPENSE';
  icon: string;
}

interface TransactionItem {
  id: string;
  walletId: string;
  targetWalletId?: string | null;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'SAVINGS_ALLOCATION';
  amount: number;
  note: string | null;
  transactionDate: string;
  cancelledAt?: string | null;
  wallet?: { name: string; color: string; isArchived?: boolean };
  targetWallet?: { name: string; color: string; isArchived?: boolean } | null;
  category?: { name: string } | null;
}

interface BudgetTemplateItem {
  id: string;
  name: string;
  description: string | null;
  rulesJson: string;
}

interface BudgetSummary {
  monthlyBudgetTarget: number;
  spentThisMonth: number;
  remainingBudget: number;
  remainingDaysInMonth: number;
  dailySafeToSpend: number;
  categoryBreakdown: { categoryName: string; amount: number; percentage: number }[];
}

const COLOR_PRESETS = ['#f472b6', '#34d399', '#60a5fa', '#fbbf24', '#a78bfa', '#fb7185'];

function renderWalletIcon(icon: string) {
  const cls = 'w-5 h-5 text-white';
  switch (icon) {
    case 'utensils':
      return <Utensils className={cls} />;
    case 'shopping-bag':
      return <ShoppingBag className={cls} />;
    case 'piggy-bank':
      return <PiggyBank className={cls} />;
    case 'credit-card':
      return <CreditCard className={cls} />;
    case 'smartphone':
      return <Smartphone className={cls} />;
    default:
      return <WalletIcon className={cls} />;
  }
}

export default function DashboardPage() {
  const router = useRouter();
  const [lang, setLang] = useState<Language>('en');
  const [user, setUser] = useState<UserSession | null>(null);
  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [totalBalance, setTotalBalance] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  const [theme, setTheme] = useState<ThemeMode>('light');

  useEffect(() => {
    const saved = localStorage.getItem('candycash_lang') as Language;
    if (saved === 'en' || saved === 'th') {
      setLang(saved);
    }
    const savedTheme = localStorage.getItem('candycash_theme') as ThemeMode;
    if (savedTheme === 'dark' || savedTheme === 'light') {
      setTheme(savedTheme);
      if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  }, []);

  const handleLangChange = (l: Language) => {
    setLang(l);
    localStorage.setItem('candycash_lang', l);
  };

  const handleThemeChange = (newTheme: ThemeMode) => {
    setTheme(newTheme);
    localStorage.setItem('candycash_theme', newTheme);
    if (newTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const t = translations[lang];

  // Modals
  const [showCreateWallet, setShowCreateWallet] = useState(false);
  const [showCreateTx, setShowCreateTx] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<WalletItem | null>(null);
  const [moveTarget, setMoveTarget] = useState<TransactionItem | null>(null);
  const [moveTargetWalletId, setMoveTargetWalletId] = useState('');
  const [cancelTarget, setCancelTarget] = useState<TransactionItem | null>(null);
  const [trashItems, setTrashItems] = useState<TransactionItem[]>([]);
  const [restoreTarget, setRestoreTarget] = useState<TransactionItem | null>(null);
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'TRASH'>('ACTIVE');

  // Form states - Create Wallet
  const [name, setName] = useState('');
  const [walletType, setWalletType] = useState<'CASH' | 'BANK' | 'EWALLET' | 'POCKET'>('CASH');
  const [color, setColor] = useState('#f472b6');
  const [icon, setIcon] = useState('wallet');
  const [initialBalance, setInitialBalance] = useState('0');

  // Form states - Create Transaction
  const [txType, setTxType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [txWalletId, setTxWalletId] = useState('');
  const [txCategoryId, setTxCategoryId] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txNote, setTxNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // F-06 states (Budget, Templates, Search/Filter, Admin Catalog)
  const [budgetSummary, setBudgetSummary] = useState<BudgetSummary | null>(null);
  const [templates, setTemplates] = useState<BudgetTemplateItem[]>([]);
  const [budgetInput, setBudgetInput] = useState('10000');
  const [budgetSaved, setBudgetSaved] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<
    'ALL' | 'INCOME' | 'EXPENSE' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'SAVINGS_ALLOCATION'
  >('ALL');
  const [filterWalletId, setFilterWalletId] = useState('');

  // Admin forms (POL-04: custom ratios & toast feedback)
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplBudget, setNewTplBudget] = useState('12000');
  const [newTplNeeds, setNewTplNeeds] = useState('50');
  const [newTplWants, setNewTplWants] = useState('30');
  const [newTplSavings, setNewTplSavings] = useState('20');
  const [adminToast, setAdminToast] = useState('');

  // F-07 Category Budget Envelopes & Over-Budget Double-Check states
  const [envelopes, setEnvelopes] = useState<BudgetEnvelopeItem[]>([]);
  const [envelopeMonth, setEnvelopeMonth] = useState('');
  const [overBudgetPrompt, setOverBudgetPrompt] = useState<OverBudgetPromptDetails | null>(null);
  // F-09a Savings Goal Jars state
  const [savingsJars, setSavingsJars] = useState<SavingsJarItem[]>([]);
  // F-10 Recurring Bills & Monthly Due Reminder state
  const [recurringBills, setRecurringBills] = useState<RecurringBillItem[]>([]);
  // F-11 Financial Analytics & CSV Export refresh trigger
  const [analyticsRefreshKey, setAnalyticsRefreshKey] = useState(0);
  // F-12 Fiscal Period Lock & Admin Unlock states
  const [fiscalPeriods, setFiscalPeriods] = useState<FiscalPeriodItem[]>([]);
  const [adminUnlockRequests, setAdminUnlockRequests] = useState<AdminUnlockRequestItem[]>([]);

  // F-09b PIN Lock, Batch Archive, Archived Drawer & POL-06 Transaction Date states
  const [archivedWallets, setArchivedWallets] = useState<WalletItem[]>([]);
  const [selectWalletsMode, setSelectWalletsMode] = useState(false);
  const [selectedWalletIds, setSelectedWalletIds] = useState<string[]>([]);
  const [pinTargetWallet, setPinTargetWallet] = useState<WalletItem | null>(null);
  const [txDate, setTxDate] = useState<string>(() => getTodayDateInputValue());
  const [txPin, setTxPin] = useState('');

  const handleTxTypeChange = (nextType: 'EXPENSE' | 'INCOME') => {
    setTxType(nextType);
    setTxCategoryId('');
    setError('');
  };

  const fetchSession = useCallback(async (): Promise<UserSession | null> => {
    try {
      const res = await fetch('/api/auth/me');
      if (!res.ok) {
        router.push('/login');
        return null;
      }
      const data = await res.json();
      setUser(data.user);
      return data.user as UserSession;
    } catch {
      router.push('/login');
      return null;
    }
  }, [router]);

  const fetchWallets = useCallback(async () => {
    try {
      const res = await fetch('/api/wallets?includeArchived=true');
      if (res.status === 403) return;
      if (!res.ok) throw new Error('Failed to load wallets');
      const data = await res.json();
      if (data.success) {
        const allWallets: WalletItem[] = data.data.wallets || [];
        const activeList = allWallets.filter((w) => !w.isArchived);
        const archivedList = allWallets.filter((w) => w.isArchived);
        setWallets(activeList);
        setArchivedWallets(archivedList);
        setTotalBalance(data.data.totalBalance);
        setTxWalletId((prev) => resolveActiveWalletId(activeList, prev));
      }
    } catch (err: any) {
      setError(err.message || 'Error fetching wallets');
    }
  }, []);

  const fetchTransactions = useCallback(async () => {
    try {
      const res = await fetch('/api/transactions');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setTransactions(data.data.transactions);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchTrash = useCallback(async () => {
    try {
      const res = await fetch('/api/trash');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setTrashItems(data.data.trashItems);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch('/api/categories');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setCategories(data.data);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchBudget = useCallback(async () => {
    try {
      const res = await fetch('/api/budget');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setBudgetSummary(data.data);
        setBudgetInput(String(data.data.monthlyBudgetTarget));
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchTemplates = useCallback(async () => {
    try {
      const res = await fetch('/api/budget-templates');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setTemplates(data.data);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchEnvelopes = useCallback(async () => {
    try {
      const res = await fetch('/api/envelopes');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setEnvelopes(data.data.envelopes || []);
        setEnvelopeMonth(data.data.month || '');
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchSavingsJars = useCallback(async () => {
    try {
      const res = await fetch('/api/savings-jars');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setSavingsJars(data.data.jars || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchRecurringBills = useCallback(async () => {
    try {
      const res = await fetch('/api/recurring-bills');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setRecurringBills(data.data.bills || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchFiscalPeriods = useCallback(async () => {
    try {
      const res = await fetch('/api/fiscal-periods');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setFiscalPeriods(data.data.periods || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchAdminUnlockRequests = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/fiscal-periods/requests');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setAdminUnlockRequests(data.data.requests || []);
      }
    } catch {
      // ignore
    }
  }, []);

  // POL-03: Resolve session role first so ADMIN sessions do not fire USER-only endpoints (removes console 403 noise while keeping backend 403 guard intact)
  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const session = await fetchSession();
        if (!active || !session) return;
        const sharedTasks: Promise<unknown>[] = [fetchCategories(), fetchTemplates()];
        if (session.role === 'USER') {
          sharedTasks.push(
            fetchWallets(),
            fetchTransactions(),
            fetchTrash(),
            fetchBudget(),
            fetchEnvelopes(),
            fetchSavingsJars(),
            fetchRecurringBills(),
            fetchFiscalPeriods()
          );
        } else if (session.role === 'ADMIN') {
          sharedTasks.push(fetchAdminUnlockRequests());
        }
        await Promise.all(sharedTasks);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDashboard();
    return () => {
      active = false;
    };
  }, [fetchSession, fetchWallets, fetchTransactions, fetchCategories, fetchTrash, fetchBudget, fetchTemplates, fetchEnvelopes, fetchSavingsJars, fetchRecurringBills, fetchFiscalPeriods, fetchAdminUnlockRequests]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  };

  const handleCreateWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const res = await fetch('/api/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          walletType,
          color,
          icon,
          initialBalance: parseFloat(initialBalance) || 0,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create wallet');
      }

      setShowCreateWallet(false);
      setName('');
      setInitialBalance('0');
      await fetchWallets();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const submitTransaction = async (overBudgetConfirmed = false) => {
    setSubmitting(true);
    setError('');

    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletId: txWalletId,
          categoryId: txCategoryId || undefined,
          type: txType,
          amount: parseFloat(txAmount),
          note: txNote,
          ...(txDate ? { transactionDate: new Date(`${txDate}T12:00:00`).toISOString() } : {}),
          ...(txType === 'EXPENSE' && txPin.trim() ? { pin: txPin.trim() } : {}),
          ...(overBudgetConfirmed ? { overBudgetConfirmed: true } : {}),
        }),
      });

      const data = await res.json();
      if (res.status === 409 && data.code === 'OVER_BUDGET_CONFIRMATION_REQUIRED' && data.details) {
        setOverBudgetPrompt(data.details as OverBudgetPromptDetails);
        return;
      }

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to record transaction');
      }

      setOverBudgetPrompt(null);
      setShowCreateTx(false);
      setTxCategoryId('');
      setTxAmount('');
      setTxNote('');
      setTxPin('');
      setTxDate(getTodayDateInputValue());
      await Promise.all([fetchWallets(), fetchTransactions(), fetchBudget(), fetchEnvelopes()]);
      setAnalyticsRefreshKey((k) => k + 1);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTransaction(false);
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setSubmitting(true);
    setError('');

    try {
      const archivedWalletId = archiveTarget.id;
      const res = await fetch(`/api/wallets/${archivedWalletId}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to archive wallet');
      }

      setArchiveTarget(null);
      setTxWalletId((prev) => (prev === archivedWalletId ? '' : prev));
      await fetchWallets();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openMoveModal = (tx: TransactionItem) => {
    const otherWallet = wallets.find((w) => w.id !== tx.walletId);
    setError('');
    setMoveTargetWalletId(otherWallet?.id || '');
    setMoveTarget(tx);
  };

  const handleConfirmMove = async () => {
    if (!moveTarget || !moveTargetWalletId) return;
    setSubmitting(true);
    setError('');

    try {
      const res = await fetch(`/api/transactions/${moveTarget.id}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetWalletId: moveTargetWalletId, confirmed: true }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to move transaction');
      }

      setMoveTarget(null);
      await Promise.all([fetchWallets(), fetchTransactions()]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setSubmitting(true);
    setError('');

    try {
      const res = await fetch(`/api/transactions/${cancelTarget.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to cancel transaction');
      }

      setCancelTarget(null);
      await Promise.all([fetchWallets(), fetchTransactions(), fetchTrash(), fetchBudget(), fetchEnvelopes()]);
      setAnalyticsRefreshKey((k) => k + 1);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setSubmitting(true);
    setError('');

    try {
      const res = await fetch(`/api/transactions/${restoreTarget.id}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to restore transaction');
      }

      setRestoreTarget(null);
      await Promise.all([fetchWallets(), fetchTransactions(), fetchTrash(), fetchBudget(), fetchEnvelopes()]);
      setAnalyticsRefreshKey((k) => k + 1);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateBudget = async (targetAmount: number) => {
    setSubmitting(true);
    setError('');
    setBudgetSaved(false);
    try {
      const res = await fetch('/api/budget', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monthlyBudgetTarget: targetAmount }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update budget');
      await fetchBudget();
      setBudgetSaved(true);
      setTimeout(() => setBudgetSaved(false), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSystemCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCatName, type: newCatType, icon: 'tag' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to create category');
      setNewCatName('');
      await fetchCategories();
      setAdminToast(t.categoryCreatedToast);
      setTimeout(() => setAdminToast(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSystemCategory = async (categoryId: string) => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/categories/${categoryId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to delete category');
      await fetchCategories();
      setAdminToast(t.categoryDeletedToast);
      setTimeout(() => setAdminToast(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateBudgetTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const needs = Number(newTplNeeds);
      const wants = Number(newTplWants);
      const savings = Number(newTplSavings);
      if (!validateTemplateRatios(needs, wants, savings)) {
        throw new Error(t.ratioSumError);
      }

      const res = await fetch('/api/budget-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newTplName,
          description: newTplDesc,
          rulesJson: JSON.stringify({
            needs,
            wants,
            savings,
            recommendedMonthlyBudget: Number(newTplBudget) || 10000,
          }),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to create template');
      setNewTplName('');
      setNewTplDesc('');
      setNewTplNeeds('50');
      setNewTplWants('30');
      setNewTplSavings('20');
      await fetchTemplates();
      setAdminToast(t.templateCreatedToast);
      setTimeout(() => setAdminToast(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBudgetTemplate = async (templateId: string) => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/budget-templates/${templateId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to delete template');
      await fetchTemplates();
      setAdminToast(t.templateDeletedToast);
      setTimeout(() => setAdminToast(''), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredTransactions = transactions.filter((tx) => {
    if (filterType !== 'ALL' && tx.type !== filterType) return false;
    if (filterWalletId && tx.walletId !== filterWalletId) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchNote = (tx.note || '').toLowerCase().includes(q);
      const matchCat = (tx.category?.name || '').toLowerCase().includes(q);
      const matchWallet = (tx.wallet?.name || '').toLowerCase().includes(q);
      if (!matchNote && !matchCat && !matchWallet) return false;
    }
    return true;
  });

  const selectedWalletForTx = wallets.find((w) => w.id === txWalletId);
  const isOverdraft =
    txType === 'EXPENSE' &&
    selectedWalletForTx &&
    parseFloat(txAmount || '0') > selectedWalletForTx.balance;

  const formatCategoryName = useCallback((name: string | null | undefined): string => {
    if (!name || name === 'Uncategorized' || name === 'ไม่ระบุหมวดหมู่') {
      return t.uncategorized;
    }
    if (lang === 'en') {
      const match = name.match(/\(([^)]+)\)$/);
      if (match) return match[1];
    } else if (lang === 'th') {
      const match = name.match(/^(.+?)\s*\([^)]+\)$/);
      if (match) return match[1];
    }
    return name;
  }, [lang, t.uncategorized]);

  const formatTemplateName = useCallback((name: string): string => {
    if (lang === 'en') {
      if (name.includes('50/30/20')) return '50/30/20 Rule (Needs / Wants / Savings)';
      const match = name.match(/\(([^)]+)\)$/);
      if (match) return match[1];
    }
    return name;
  }, [lang]);

  const iconPresets = [
    { id: 'wallet', label: lang === 'th' ? 'กระเป๋า' : 'Wallet' },
    { id: 'utensils', label: lang === 'th' ? 'อาหาร' : 'Food' },
    { id: 'shopping-bag', label: lang === 'th' ? 'ช้อปปิ้ง' : 'Shopping' },
    { id: 'piggy-bank', label: lang === 'th' ? 'ออมเงิน' : 'Savings' },
    { id: 'credit-card', label: lang === 'th' ? 'ธนาคาร' : 'Bank' },
    { id: 'smartphone', label: 'E-Wallet' },
  ];

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-pink-50/50 text-slate-500 text-sm">
        {t.loading}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-pink-50/80 via-white to-pink-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-800 dark:text-slate-100 pb-16 overflow-x-hidden transition-colors duration-300">
      {/* Decorative Soft Candy Pastel Blobs */}
      <div className="pointer-events-none fixed -top-32 -left-32 w-96 h-96 rounded-full bg-pink-200/25 dark:bg-pink-900/15 blur-3xl animate-pulse" />
      <div className="pointer-events-none fixed -bottom-32 -right-32 w-96 h-96 rounded-full bg-teal-100/20 dark:bg-teal-900/15 blur-3xl" />
      <div className="pointer-events-none fixed top-1/3 -right-20 w-80 h-80 rounded-full bg-rose-100/25 dark:bg-purple-900/10 blur-2xl" />

      {/* Shimmering Glitter Background Overlay */}
      <GlitterOverlay />

      {/* Twinkling & Floating Stars / Sparkles & Candies scattered across Dashboard background */}
      {/* Top Left */}
      <div className="pointer-events-none fixed top-20 left-6 z-0 hidden md:flex items-center gap-2">
        <SparkleIcon size={24} color="#fde047" />
        <CandyIcon size={20} className="-rotate-12" />
        <SparkleIcon size={14} color="#f472b6" reverse />
      </div>
      {/* Top Right */}
      <div className="pointer-events-none fixed top-24 right-8 z-0 hidden md:flex items-center gap-2 opacity-85">
        <SparkleIcon size={20} color="#6ee7b7" reverse />
        <LollipopIcon size={22} className="rotate-12" />
        <SparkleIcon size={12} color="#fbcfe8" />
      </div>
      {/* Mid Left */}
      <div className="pointer-events-none fixed top-1/3 left-4 z-0 hidden lg:flex flex-col items-center gap-3 opacity-80">
        <SparkleIcon size={18} color="#fde047" />
        <BonbonIcon size={28} className="-rotate-12" />
        <SparkleIcon size={12} color="#a7f3d0" reverse />
        <CandyIcon size={24} className="rotate-45" />
      </div>
      {/* Mid Right */}
      <div className="pointer-events-none fixed top-1/2 right-4 z-0 hidden lg:flex flex-col items-center gap-3 opacity-80">
        <SparkleIcon size={15} color="#f472b6" reverse />
        <LollipopIcon size={28} className="-rotate-12" />
        <SparkleIcon size={20} color="#6ee7b7" />
        <BonbonIcon size={22} className="rotate-12" />
      </div>
      {/* Bottom Left */}
      <div className="pointer-events-none fixed bottom-16 left-6 z-0 hidden sm:flex items-center gap-2 opacity-85">
        <SparkleIcon size={24} color="#f472b6" reverse />
        <CandyIcon size={22} className="rotate-12" />
        <SparkleIcon size={14} color="#fde047" />
      </div>
      {/* Bottom Right */}
      <div className="pointer-events-none fixed bottom-12 right-8 z-0 hidden sm:flex items-center gap-2 opacity-85">
        <SparkleIcon size={26} color="#6ee7b7" />
        <LollipopIcon size={24} className="-rotate-12" />
        <SparkleIcon size={15} color="#fbcfe8" reverse />
        <SparkleIcon size={12} color="#fde047" />
      </div>

      <header className="border-b border-pink-100/70 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md sticky top-0 z-20 shadow-sm shadow-pink-100/40 dark:shadow-slate-950/40 transition-colors duration-300">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-pink-200 via-pink-100 to-teal-100 dark:from-slate-800 dark:via-pink-950/40 dark:to-slate-800 flex items-center justify-center shadow-sm shadow-pink-100 dark:shadow-slate-950 border border-pink-200/60 dark:border-slate-700 ring-2 ring-pink-50 dark:ring-slate-800">
              <CandyIcon className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-pink-500">
              {t.brandName}
            </span>
            {user && (
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  user.role === 'ADMIN'
                    ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 border-teal-200/60 dark:border-teal-800'
                    : 'bg-pink-50 dark:bg-pink-950/40 text-pink-600 dark:text-pink-400 border-pink-200/60 dark:border-pink-800'
                }`}
              >
                {user.role === 'ADMIN' ? t.adminRole : t.userRole}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle theme={theme} onChange={handleThemeChange} />
            <LanguageToggle lang={lang} onChange={handleLangChange} />
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium hidden sm:inline">{user?.fullName}</span>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/40 transition font-medium border border-transparent hover:border-rose-100 dark:hover:border-rose-900"
            >
              <LogOut className="w-4 h-4" />
              {t.signOut}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-5xl mx-auto p-6 space-y-6">
        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 shadow-sm">
            {error}
          </div>
        )}

        {user?.role === 'ADMIN' ? (
          <div className="space-y-6">
            <div className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-teal-100 dark:border-slate-800 shadow-sm flex items-center gap-4 transition-colors">
              <div className="w-10 h-10 rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0 border border-teal-200/60 dark:border-teal-800">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.adminBannerTitle}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t.adminBannerDesc}</p>
              </div>
            </div>

            {adminToast && (
              <div
                role="status"
                className="inline-flex items-center gap-2 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-4 py-2.5 text-xs font-semibold text-teal-700 dark:text-teal-300 shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{adminToast}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* System Categories Manager */}
              <section className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm space-y-4 transition-colors">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <LollipopIcon className="w-4 h-4" />
                  {t.manageSystemCategories} ({categories.length})
                </h3>
                <form onSubmit={handleCreateSystemCategory} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder={t.categoryNamePlaceholder}
                    className="flex-1 rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 px-3 py-2 text-xs focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                  />
                  <select
                    value={newCatType}
                    onChange={(e) => setNewCatType(e.target.value as 'EXPENSE' | 'INCOME')}
                    className="rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-2 py-2 text-xs text-slate-700 dark:text-slate-200 focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                  >
                    <option value="EXPENSE">{t.expenseBadge}</option>
                    <option value="INCOME">{t.incomeBadge}</option>
                  </select>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-2xl bg-pink-400 dark:bg-pink-500 px-4 py-2 text-xs font-semibold text-white hover:bg-pink-500 dark:hover:bg-pink-600 disabled:opacity-50 shadow-sm shadow-pink-200 dark:shadow-none"
                  >
                    {t.add}
                  </button>
                </form>
                <div className="divide-y divide-pink-50 dark:divide-slate-800 max-h-64 overflow-y-auto">
                  {categories.map((cat) => {
                    const isCore = CORE_SYSTEM_CATEGORY_IDS.has(cat.id);
                    return (
                      <div key={cat.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                            {formatCategoryName(cat.name)}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800">
                            {t.activeBadge}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              cat.type === 'INCOME'
                                ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800'
                                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200/60 dark:border-rose-800'
                            }`}
                          >
                            {cat.type === 'INCOME' ? t.incomeBadge : t.expenseBadge}
                          </span>
                          <button
                            type="button"
                            disabled={submitting || isCore}
                            onClick={() => handleDeleteSystemCategory(cat.id)}
                            title={isCore ? t.coreProtectedTooltip : t.delete}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:cursor-not-allowed transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Starter Budget Templates Manager */}
              <section className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm space-y-4 transition-colors">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <CandyIcon className="w-4 h-4" />
                  {t.manageBudgetTemplates} ({templates.length})
                </h3>
                <form onSubmit={handleCreateBudgetTemplate} className="space-y-2">
                  <input
                    type="text"
                    required
                    value={newTplName}
                    onChange={(e) => setNewTplName(e.target.value)}
                    placeholder={t.templateNamePlaceholder}
                    className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 px-3 py-2 text-xs focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                        {t.ratioNeedsLabel}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        required
                        value={newTplNeeds}
                        onChange={(e) => setNewTplNeeds(e.target.value)}
                        className="w-full rounded-xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:border-pink-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                        {t.ratioWantsLabel}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        required
                        value={newTplWants}
                        onChange={(e) => setNewTplWants(e.target.value)}
                        className="w-full rounded-xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:border-pink-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                        {t.ratioSavingsLabel}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        required
                        value={newTplSavings}
                        onChange={(e) => setNewTplSavings(e.target.value)}
                        className="w-full rounded-xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:border-pink-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTplDesc}
                      onChange={(e) => setNewTplDesc(e.target.value)}
                      placeholder={t.templateDescPlaceholder}
                      className="flex-1 rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 px-3 py-2 text-xs focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                    />
                    <input
                      type="number"
                      min="100"
                      value={newTplBudget}
                      onChange={(e) => setNewTplBudget(e.target.value)}
                      placeholder={t.templateBudgetPlaceholder}
                      className="w-28 rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 px-3 py-2 text-xs focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-2xl bg-teal-400 dark:bg-teal-500 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-500 dark:hover:bg-teal-600 disabled:opacity-50 shadow-sm shadow-teal-200 dark:shadow-none"
                    >
                      {t.create}
                    </button>
                  </div>
                </form>
                <div className="divide-y divide-pink-50 dark:divide-slate-800 max-h-64 overflow-y-auto">
                  {templates.map((tpl) => {
                    const recBudget = parseTemplateBudget(tpl.rulesJson);
                    const parsedRules = parseTemplateRules(tpl.rulesJson);
                    const isCoreTpl = CORE_BUDGET_TEMPLATE_IDS.has(tpl.id);
                    const ratioLabel =
                      parsedRules.needs !== null &&
                      parsedRules.wants !== null &&
                      parsedRules.savings !== null
                        ? `${parsedRules.needs}/${parsedRules.wants}/${parsedRules.savings}`
                        : null;
                    return (
                      <div key={tpl.id} className="py-2.5 text-xs flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-slate-800 dark:text-slate-100">
                              {formatBilingualLabel(formatTemplateName(tpl.name), lang)}
                            </p>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800">
                              {t.activeBadge}
                            </span>
                            {ratioLabel && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border border-pink-200/60 dark:border-pink-800">
                                {ratioLabel}
                              </span>
                            )}
                          </div>
                          {tpl.description && (
                            <p className="text-[11px] text-slate-400 dark:text-slate-400 mt-0.5">
                              {formatBilingualLabel(tpl.description, lang)}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {recBudget !== null && (
                            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800">
                              {t.recommendedBudgetLabel} ฿{recBudget.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={submitting || isCoreTpl}
                            onClick={() => handleDeleteBudgetTemplate(tpl.id)}
                            title={isCoreTpl ? t.coreProtectedTooltip : t.delete}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:cursor-not-allowed transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Fiscal Period Unlock Requests Queue (F-12 / BR-03 Privacy-Safe) */}
            <AdminUnlockRequestsCard
              lang={lang}
              requests={adminUnlockRequests}
              onRefresh={fetchAdminUnlockRequests}
              onToast={(msg) => {
                setAdminToast(msg);
                setTimeout(() => setAdminToast(''), 3000);
              }}
            />
          </div>
        ) : (
          <>
            {/* Top Summary Banner */}
            <section className="rounded-3xl bg-gradient-to-r from-pink-400 via-pink-400 to-rose-300 dark:from-slate-900 dark:via-purple-950/70 dark:to-slate-900 dark:border dark:border-purple-900/40 p-7 text-white shadow-lg shadow-pink-200/50 dark:shadow-slate-950/60 relative overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-colors duration-300">
              <div className="pointer-events-none absolute -right-12 -bottom-12 w-48 h-48 rounded-full bg-white/15 blur-xl" />
              <div className="pointer-events-none absolute top-0 right-1/4 w-32 h-32 rounded-full bg-teal-100/20 blur-lg" />
              {/* Sparkles on Banner */}
              <div className="pointer-events-none absolute top-3.5 right-6 opacity-80 hidden sm:block">
                <SparkleIcon size={18} color="#fef08a" />
              </div>
              <div className="pointer-events-none absolute bottom-3 left-1/3 opacity-70 hidden sm:block">
                <SparkleIcon size={14} color="#ffffff" reverse />
              </div>
              <div className="relative z-10">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/25 dark:bg-white/10 backdrop-blur-md text-[11px] font-medium text-white mb-1.5 border border-white/30 dark:border-white/15">
                  <LollipopIcon className="w-3.5 h-3.5" />
                  <span>{t.totalNetBalance}</span>
                </div>
                <p className="text-3xl sm:text-4xl font-bold mt-1 tracking-tight">
                  ฿{totalBalance.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[11px] text-white/90 mt-1 font-normal">
                  {t.totalNetBalanceHint}
                </p>
              </div>
              <div className="relative z-10 flex items-center gap-2.5">
                <button
                  onClick={() => {
                    setError('');
                    setTxCategoryId('');
                    setTxWalletId((prev) => resolveActiveWalletId(wallets, prev));
                    setShowCreateTx(true);
                  }}
                  disabled={wallets.length === 0}
                  className="inline-flex items-center gap-2 rounded-2xl bg-white/25 dark:bg-white/10 backdrop-blur-md px-4 py-2.5 text-sm font-semibold text-white border border-white/40 dark:border-white/20 hover:bg-white/35 dark:hover:bg-white/20 transition shadow-sm disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  {t.recordTransaction}
                </button>
                <button
                  onClick={() => {
                    setError('');
                    setShowCreateWallet(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-2xl bg-white dark:bg-teal-500 px-4 py-2.5 text-sm font-semibold text-pink-500 dark:text-slate-950 shadow-md hover:bg-pink-50 dark:hover:bg-teal-400 transition"
                >
                  <Plus className="w-4 h-4" />
                  {t.createFolder}
                </button>
              </div>
            </section>

            {/* Daily Safe-to-Spend & Expense Breakdown (F-06) */}
            {budgetSummary && (
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm shadow-pink-100/40 dark:shadow-slate-950/40 space-y-3 transition-colors">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                      <div className="w-7 h-7 rounded-xl bg-pink-100 dark:bg-pink-950/40 text-pink-500 dark:text-pink-400 flex items-center justify-center">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      {t.dailySafeToSpend}
                    </h2>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 border border-teal-200/50 dark:border-teal-800/60">
                      {budgetSummary.remainingDaysInMonth} {t.daysLeft}
                    </span>
                  </div>
                  <p className="text-3xl font-bold text-pink-500 dark:text-pink-400">
                    ฿{budgetSummary.dailySafeToSpend.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                    <span className="text-xs font-medium text-slate-400"> {t.perDay}</span>
                  </p>
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type="number"
                          min="0"
                          value={budgetInput}
                          onChange={(e) => setBudgetInput(e.target.value)}
                          placeholder="0.00"
                          className="w-full rounded-2xl border border-pink-200/80 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:border-pink-400 dark:focus:border-teal-400 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-pink-100 dark:focus:ring-teal-950 transition"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleUpdateBudget(Number(budgetInput))}
                        className="shrink-0 whitespace-nowrap rounded-2xl bg-gradient-to-r from-pink-400 to-rose-300 dark:from-pink-500 dark:to-teal-500 hover:from-pink-500 hover:to-rose-400 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-pink-200 dark:shadow-slate-950 active:scale-[0.98] transition disabled:opacity-50"
                      >
                        {t.setBudgetButton}
                      </button>
                    </div>

                    {budgetSaved && (
                      <div
                        role="status"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.budgetSavedSuccess}</span>
                      </div>
                    )}

                    {templates.length > 0 && (
                      <div className="w-full">
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const tpl = templates.find((t) => t.id === e.target.value);
                            if (!tpl) return;
                            try {
                              const parsed = JSON.parse(tpl.rulesJson);
                              const rec = Number(parsed.recommendedMonthlyBudget || 10000);
                              setBudgetInput(String(rec));
                              handleUpdateBudget(rec);
                            } catch {
                              handleUpdateBudget(10000);
                            }
                          }}
                          className="w-full rounded-2xl border border-pink-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:border-pink-400 dark:focus:border-teal-400 focus:outline-none shadow-sm cursor-pointer hover:border-pink-300 dark:hover:border-slate-600 transition"
                        >
                          <option value="">{t.useTemplateOption}</option>
                          {templates.map((tplItem) => {
                            const rec = parseTemplateBudget(tplItem.rulesJson);
                            const rules = parseTemplateRules(tplItem.rulesJson);
                            const ratioSuffix =
                              rules.needs !== null && rules.wants !== null && rules.savings !== null
                                ? ` [${rules.needs}/${rules.wants}/${rules.savings}]`
                                : '';
                            const budgetSuffix =
                              rec !== null
                                ? ` — ฿${rec.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US')}`
                                : '';
                            return (
                              <option key={tplItem.id} value={tplItem.id}>
                                {formatBilingualLabel(formatTemplateName(tplItem.name), lang)}
                                {ratioSuffix}
                                {budgetSuffix}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-pink-100 dark:border-slate-800 shadow-sm shadow-pink-100/40 dark:shadow-slate-950/40 space-y-3 transition-colors">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                      <div className="w-7 h-7 rounded-xl bg-rose-100 dark:bg-rose-950/40 text-rose-500 dark:text-rose-400 flex items-center justify-center">
                        <TrendingDown className="w-4 h-4" />
                      </div>
                      {t.monthlyExpenseBreakdown}
                    </h2>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200/50 dark:border-rose-900/60">
                      {t.spentSoFar} ฿{budgetSummary.spentThisMonth.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  {budgetSummary.categoryBreakdown.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">{t.noExpensesThisMonth}</p>
                  ) : (
                    <div className="space-y-2 max-h-28 overflow-y-auto">
                      {budgetSummary.categoryBreakdown.map((item) => (
                        <div key={item.categoryName} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">{formatCategoryName(item.categoryName)}</span>
                            <span className="text-slate-400 dark:text-slate-400">
                              ฿{item.amount.toLocaleString(lang === 'th' ? 'th-TH' : 'en-US')} ({item.percentage}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-pink-50 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-pink-400 to-rose-300 dark:from-pink-500 dark:to-teal-400 rounded-full"
                              style={{ width: `${Math.min(100, item.percentage)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Category Budget Envelopes (F-07) */}
            <BudgetEnvelopesPanel
              lang={lang}
              month={envelopeMonth}
              envelopes={envelopes}
              categories={categories}
              formatCategoryName={formatCategoryName}
              onRefresh={fetchEnvelopes}
            />

            {/* Savings Goal Jars & Target Predictor (F-09a) */}
            <SavingsJarsPanel
              lang={lang}
              jars={savingsJars}
              wallets={wallets}
              onRefreshJars={fetchSavingsJars}
              onAllocationSuccess={async () => {
                await Promise.all([
                  fetchWallets(),
                  fetchTransactions(),
                  fetchBudget(),
                  fetchEnvelopes(),
                  fetchSavingsJars(),
                  fetchRecurringBills(),
                ]);
                setAnalyticsRefreshKey((k) => k + 1);
              }}
            />

            {/* Recurring Bills & Monthly Due Reminder (F-10) */}
            <RecurringBillsPanel
              lang={lang}
              bills={recurringBills}
              wallets={wallets}
              categories={categories}
              formatCategoryName={formatCategoryName}
              onRefreshBills={fetchRecurringBills}
              onPaymentSuccess={async () => {
                await Promise.all([
                  fetchWallets(),
                  fetchTransactions(),
                  fetchBudget(),
                  fetchEnvelopes(),
                  fetchSavingsJars(),
                  fetchRecurringBills(),
                ]);
                setAnalyticsRefreshKey((k) => k + 1);
              }}
            />

            {/* Financial Analytics Dashboard & CSV Export (F-11) */}
            <AnalyticsAndExportPanel
              lang={lang}
              wallets={[...wallets, ...archivedWallets]}
              refreshKey={analyticsRefreshKey}
              formatCategoryName={formatCategoryName}
            />

            {/* Fiscal Month-End Closing Lock & Unlock Request (F-12 / BR-08) */}
            <UserFiscalPeriodPanel
              lang={lang}
              periods={fiscalPeriods}
              onRefresh={fetchFiscalPeriods}
            />

            {/* Wallets Grid */}
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <FolderOpen className="w-5 h-5 text-pink-400" />
                  {t.yourFolders} ({wallets.length})
                </h2>
                <div className="flex items-center gap-2 flex-wrap">
                  {wallets.length >= 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectWalletsMode((prev) => {
                          if (prev) setSelectedWalletIds([]);
                          return !prev;
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-semibold transition shadow-sm ${
                        selectWalletsMode
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
                      }`}
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      {selectWalletsMode ? t.exitSelectButton : t.selectMultipleButton}
                    </button>
                  )}
                  {wallets.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setShowTransferModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-3.5 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition shadow-sm"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      {lang === 'th' ? 'โอนข้ามโฟลเดอร์' : 'Transfer'}
                    </button>
                  )}
                </div>
              </div>

              {wallets.length === 0 ? (
                <div className="rounded-3xl bg-white/80 dark:bg-slate-900/60 border border-dashed border-pink-200 dark:border-slate-800 p-10 text-center text-slate-500 dark:text-slate-400 text-sm">
                  {t.noFoldersYet}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {wallets.map((wallet) => {
                    const isSelected = selectedWalletIds.includes(wallet.id);
                    return (
                      <div
                        key={wallet.id}
                        className={`rounded-3xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md p-5 border shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-4 ${
                          isSelected
                            ? 'border-amber-400 ring-2 ring-amber-200 dark:ring-amber-900/60'
                            : 'border-pink-100 dark:border-slate-800 hover:border-pink-200 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            {selectWalletsMode && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  setSelectedWalletIds((prev) =>
                                    prev.includes(wallet.id)
                                      ? prev.filter((id) => id !== wallet.id)
                                      : [...prev, wallet.id]
                                  )
                                }
                                className="h-4 w-4 rounded border-amber-300 text-amber-500 focus:ring-amber-400 cursor-pointer shrink-0"
                              />
                            )}
                            <div
                              className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-md ring-2 ring-white dark:ring-slate-800 shrink-0"
                              style={{ backgroundColor: wallet.color }}
                            >
                              {renderWalletIcon(wallet.icon)}
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                {formatBilingualLabel(wallet.name, lang)}
                              </h3>
                              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-pink-50 dark:bg-slate-800 text-pink-700 dark:text-pink-300 border border-pink-200/60 dark:border-slate-700">
                                  {formatWalletTypeLabel(wallet.walletType, lang)}
                                </span>
                                {wallet.isLocked && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800">
                                    <Lock className="w-2.5 h-2.5" />
                                    {t.pinLockedBadge}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setError('');
                                setPinTargetWallet(wallet);
                              }}
                              title={wallet.isLocked ? t.unlockPinButton : t.lockWithPinButton}
                              className={`p-2 rounded-xl transition ${
                                wallet.isLocked
                                  ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                  : 'text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                              }`}
                            >
                              {wallet.isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setError('');
                                setArchiveTarget(wallet);
                              }}
                              title={t.archiveModalTitle}
                              className="text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 p-2 rounded-xl hover:bg-amber-50 dark:hover:bg-amber-950/40 transition"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="border-t border-pink-50 dark:border-slate-800 pt-3">
                          <p className="text-xs text-slate-400 font-medium">{t.folderBalance}</p>
                          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                            ฿{Number(wallet.balance).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* F-09b Modular PIN Lock, Multi-Select Batch Archive & Archived Folders Drawer */}
              <WalletPinAndBatchBar
                lang={lang}
                activeWallets={wallets}
                archivedWallets={archivedWallets}
                selectMode={selectWalletsMode}
                selectedWalletIds={selectedWalletIds}
                pinTargetWallet={pinTargetWallet}
                onToggleSelectMode={() => {
                  setSelectWalletsMode((prev) => {
                    if (prev) setSelectedWalletIds([]);
                    return !prev;
                  });
                }}
                onClearSelection={() => {
                  setSelectedWalletIds([]);
                  setSelectWalletsMode(false);
                }}
                onClosePinModal={() => setPinTargetWallet(null)}
                onRefreshAll={async () => {
                  await Promise.all([
                    fetchWallets(),
                    fetchTransactions(),
                    fetchBudget(),
                    fetchEnvelopes(),
                    fetchSavingsJars(),
                    fetchRecurringBills(),
                  ]);
                }}
              />
            </section>

            {/* Transactions & Trash Section (F-03, F-04, F-05) */}
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-pink-100/80 dark:border-slate-800 pb-3">
                <div className="inline-flex p-1 rounded-2xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-pink-100/80 dark:border-slate-800 shadow-sm gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('ACTIVE')}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                      activeTab === 'ACTIVE'
                        ? 'bg-pink-400 dark:bg-pink-500 text-white shadow-sm shadow-pink-200 dark:shadow-none'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    <ReceiptText className="w-4 h-4" />
                    {t.recentTab} ({transactions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('TRASH')}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                      activeTab === 'TRASH'
                        ? 'bg-teal-400 dark:bg-teal-500 text-white shadow-sm shadow-teal-200 dark:shadow-none'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                    {t.trashTab} ({trashItems.length})
                  </button>
                </div>
              </div>

              {activeTab === 'ACTIVE' ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-pink-300 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t.searchPlaceholder}
                        className="w-full rounded-2xl border border-pink-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 pl-10 pr-4 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none focus:ring-4 focus:ring-pink-100/70 dark:focus:ring-pink-900/30 transition-all font-normal"
                      />
                    </div>
                    <select
                      value={filterType}
                      onChange={(e) =>
                        setFilterType(
                          e.target.value as
                            | 'ALL'
                            | 'INCOME'
                            | 'EXPENSE'
                            | 'TRANSFER_OUT'
                            | 'TRANSFER_IN'
                            | 'SAVINGS_ALLOCATION'
                        )
                      }
                      className="rounded-2xl border border-pink-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none font-normal"
                    >
                      <option value="ALL">{t.allTypes}</option>
                      <option value="INCOME">{t.incomeType}</option>
                      <option value="EXPENSE">{t.expenseType}</option>
                      <option value="TRANSFER_OUT">{lang === 'th' ? 'โอนออก (TRANSFER_OUT)' : 'Transfer Out'}</option>
                      <option value="TRANSFER_IN">{lang === 'th' ? 'โอนเข้า (TRANSFER_IN)' : 'Transfer In'}</option>
                      <option value="SAVINGS_ALLOCATION">{lang === 'th' ? 'หยอดกระปุก (SAVINGS)' : 'Savings Allocation'}</option>
                    </select>
                    <select
                      value={filterWalletId}
                      onChange={(e) => setFilterWalletId(e.target.value)}
                      className="rounded-2xl border border-teal-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-teal-400 dark:focus:border-teal-500 focus:outline-none font-normal"
                    >
                      <option value="">{t.allFolders}</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {formatBilingualLabel(w.name, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {filteredTransactions.length === 0 ? (
                    <div className="rounded-3xl bg-white/80 dark:bg-slate-900/60 border border-pink-100 dark:border-slate-800 p-8 text-center text-slate-500 dark:text-slate-400 text-sm shadow-sm font-normal">
                      {transactions.length === 0 ? t.emptyRecentEntries : t.noMatchingEntries}
                    </div>
                  ) : (
                    <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-pink-100/80 dark:border-slate-800 shadow-md shadow-pink-500/5 divide-y divide-pink-50/80 dark:divide-slate-800/80 overflow-hidden">
                      {filteredTransactions.slice(0, 15).map((tx) => {
                        const isProtectedLeg = isSingleLegProtectedType(tx.type);
                        const isTransfer = tx.type === 'TRANSFER_OUT' || tx.type === 'TRANSFER_IN';
                        const isSavings = tx.type === 'SAVINGS_ALLOCATION';
                        const sign = formatTransferAmountSign(tx.type);
                        const typeLabel =
                          tx.type === 'INCOME'
                            ? t.incomeBadge
                            : tx.type === 'EXPENSE'
                            ? t.expenseBadge
                            : tx.type === 'TRANSFER_OUT'
                            ? lang === 'th'
                              ? 'โอนออก'
                              : 'Transfer Out'
                            : tx.type === 'TRANSFER_IN'
                            ? lang === 'th'
                              ? 'โอนเข้า'
                              : 'Transfer In'
                            : lang === 'th'
                            ? 'ออมเข้ากระปุก'
                            : 'Savings';

                        return (
                        <div key={tx.id} className="p-4 flex items-center justify-between hover:bg-pink-50/30 dark:hover:bg-slate-800/40 transition">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-10 h-10 rounded-2xl flex items-center justify-center shadow-sm ${
                                isTransfer
                                  ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-200/50 dark:border-sky-800/40'
                                  : isSavings
                                  ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 border border-violet-200/50 dark:border-violet-800/40'
                                  : tx.type === 'INCOME'
                                  ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 border border-teal-200/50 dark:border-teal-800/40'
                                  : 'bg-pink-50 dark:bg-pink-950/40 text-pink-600 dark:text-pink-400 border border-pink-200/50 dark:border-pink-800/40'
                              }`}
                            >
                              {isTransfer ? (
                                <ArrowLeftRight className="w-5 h-5" />
                              ) : isSavings ? (
                                <PiggyBank className="w-5 h-5" />
                              ) : tx.type === 'INCOME' ? (
                                <ArrowDownLeft className="w-5 h-5" />
                              ) : (
                                <ArrowUpRight className="w-5 h-5" />
                              )}
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                                {formatBilingualLabel(tx.note, lang) || formatCategoryName(tx.category?.name) || typeLabel}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                <p className="text-xs text-slate-400 dark:text-slate-500 font-normal">
                                  {formatBilingualLabel(tx.wallet?.name, lang)}
                                  {isTransfer && tx.targetWallet?.name
                                    ? ` ${tx.type === 'TRANSFER_OUT' ? '->' : '<-'} ${formatBilingualLabel(tx.targetWallet.name, lang)}`
                                    : ''}{' '}
                                  • {new Date(tx.transactionDate).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US')}
                                </p>
                                {isProtectedLeg ? (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/60">
                                    {typeLabel}
                                  </span>
                                ) : isWithin7Days(tx.transactionDate) ? (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/50">
                                    {t.cancelEligibleBadge}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200/50">
                                    {t.cancelExpiredBadge}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p
                                className={`text-sm font-bold ${
                                  isTransfer
                                    ? 'text-sky-600 dark:text-sky-400'
                                    : isSavings
                                    ? 'text-violet-600 dark:text-violet-400'
                                    : tx.type === 'INCOME'
                                    ? 'text-teal-600 dark:text-teal-400'
                                    : 'text-pink-600 dark:text-pink-400'
                                }`}
                              >
                                {sign}฿
                                {Number(tx.amount).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                              </p>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">{t.successBadge}</span>
                            </div>
                            {!isProtectedLeg && (
                              <div className="flex items-center gap-1">
                                {wallets.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => openMoveModal(tx)}
                                    title={t.moveModalTitle}
                                    className="p-2 rounded-xl text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition"
                                  >
                                    <ArrowLeftRight className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setError('');
                                    setCancelTarget(tx);
                                  }}
                                  title={t.cancelModalTitle}
                                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                trashItems.length === 0 ? (
                  <div className="rounded-3xl bg-white/80 dark:bg-slate-900/60 border border-pink-100 dark:border-slate-800 p-8 text-center text-slate-500 dark:text-slate-400 text-sm shadow-sm font-normal">
                    {t.emptyTrash}
                  </div>
                ) : (
                  <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-pink-100/80 dark:border-slate-800 shadow-md shadow-pink-500/5 divide-y divide-pink-50/80 dark:divide-slate-800/80 overflow-hidden">
                    {trashItems.map((tx) => (
                      <div key={tx.id} className="p-4 flex items-center justify-between hover:bg-pink-50/30 dark:hover:bg-slate-800/40 transition bg-slate-50/40 dark:bg-slate-950/40">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500">
                            <Trash2 className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-600 dark:text-slate-400 line-through">
                              {formatBilingualLabel(tx.note, lang) || formatCategoryName(tx.category?.name) || (tx.type === 'INCOME' ? t.incomeBadge : t.expenseBadge)}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <p className="text-xs text-slate-400 dark:text-slate-500 font-normal">
                                {formatBilingualLabel(tx.wallet?.name, lang)} • {new Date(tx.transactionDate).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US')}
                              </p>
                              {isWithin7Days(tx.cancelledAt) ? (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/50">
                                  {t.restoreEligibleBadge}
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200/50">
                                  {t.restoreExpiredBadge}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="text-sm font-bold text-slate-400 dark:text-slate-500 line-through">
                              {tx.type === 'INCOME' ? '+' : '-'}฿
                              {Number(tx.amount).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                            </p>
                            <span className="text-[10px] text-rose-500 font-semibold">{t.cancelledBadge}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setError('');
                              setRestoreTarget(tx);
                            }}
                            title={t.restoreModalTitle}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition border border-teal-200 dark:border-teal-800 shadow-sm"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {t.restoreButton}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
            </section>
          </>
        )}
      </main>

      {/* Create Transaction Modal (F-03) */}
      {showCreateTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl shadow-pink-500/15 dark:shadow-none border border-pink-100 dark:border-slate-800 space-y-4">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.createTxModalTitle}</h3>

            {error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleCreateTransaction} className="space-y-4">
              {/* Type Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-pink-50/60 dark:bg-slate-800/80 rounded-2xl text-xs font-semibold border border-pink-100 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => handleTxTypeChange('EXPENSE')}
                  className={`py-2 rounded-xl transition ${
                    txType === 'EXPENSE'
                      ? 'bg-pink-400 dark:bg-pink-500 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {t.expenseType}
                </button>
                <button
                  type="button"
                  onClick={() => handleTxTypeChange('INCOME')}
                  className={`py-2 rounded-xl transition ${
                    txType === 'INCOME'
                      ? 'bg-teal-400 dark:bg-teal-500 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {t.incomeType}
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.folderLabel}</label>
                <select
                  value={txWalletId}
                  onChange={(e) => setTxWalletId(e.target.value)}
                  required
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {formatBilingualLabel(w.name, lang)} (฿{w.balance.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.categoryLabel}</label>
                <select
                  value={txCategoryId}
                  onChange={(e) => setTxCategoryId(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                >
                  <option value="">{t.uncategorized}</option>
                  {categories
                    .filter((c) => c.type === txType)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatCategoryName(c.name)}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.amountLabel}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                />
              </div>

              {/* Overdraft Warning Banner (BR-02) */}
              {isOverdraft && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {t.overdraftWarning}
                </div>
              )}

              {/* POL-06: Transaction Date Picker for backdated receipts */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t.transactionDateLabel}
                </label>
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                />
              </div>

              {/* BR-09: Folder Spending PIN input when spending from a locked folder */}
              {txType === 'EXPENSE' && selectedWalletForTx?.isLocked && (
                <div>
                  <label className="block text-xs font-semibold text-amber-700 dark:text-amber-300 mb-1 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    {t.pinRequiredOutflowLabel}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={txPin}
                    onChange={(e) => setTxPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={t.pinPlaceholder}
                    className="w-full rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/30 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm tracking-widest focus:border-amber-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.noteLabel}</label>
                <input
                  type="text"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder={t.notePlaceholder}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setTxPin('');
                    setShowCreateTx(false);
                  }}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !!isOverdraft || !isValidTransactionAmountInput(txAmount)}
                  className="rounded-2xl bg-pink-400 dark:bg-pink-500 px-4 py-2 text-xs font-semibold text-white hover:bg-pink-500 dark:hover:bg-pink-600 disabled:opacity-50 shadow-sm shadow-pink-200 dark:shadow-none"
                >
                  {submitting ? t.recordingButton : t.recordButton}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* F-07 Over-Budget Double-Check Alert Modal */}
      {overBudgetPrompt && (
        <OverBudgetConfirmModal
          lang={lang}
          details={overBudgetPrompt}
          submitting={submitting}
          error={error}
          formatCategoryName={formatCategoryName}
          onCancel={() => {
            setOverBudgetPrompt(null);
            setError('');
          }}
          onConfirm={() => submitTransaction(true)}
        />
      )}

      {/* Create Wallet Modal (F-02) */}
      {showCreateWallet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl shadow-pink-500/15 dark:shadow-none border border-pink-100 dark:border-slate-800 space-y-4">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.createWalletModalTitle}</h3>

            {error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleCreateWallet} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.walletNameLabel}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.walletNamePlaceholder}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.walletTypeLabel}</label>
                <select
                  value={walletType}
                  onChange={(e) => setWalletType(e.target.value as any)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                >
                  <option value="CASH">CASH</option>
                  <option value="BANK">BANK</option>
                  <option value="EWALLET">EWALLET</option>
                  <option value="POCKET">POCKET</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.initialBalanceLabel}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">{t.walletColorLabel}</label>
                <div className="flex items-center gap-2">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setColor(c)}
                      className={`w-7 h-7 rounded-full border-2 transition-all ${
                        color === c ? 'border-pink-600 dark:border-pink-400 scale-110 shadow-sm' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">{t.walletIconLabel}</label>
                <div className="grid grid-cols-3 gap-2">
                  {iconPresets.map((ic) => (
                    <button
                      type="button"
                      key={ic.id}
                      onClick={() => setIcon(ic.id)}
                      className={`px-2 py-1.5 rounded-2xl border text-xs font-medium transition ${
                        icon === ic.id
                          ? 'border-pink-400 dark:border-pink-500 bg-pink-50 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 font-semibold'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {ic.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setShowCreateWallet(false);
                  }}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-2xl bg-pink-400 dark:bg-pink-500 px-4 py-2 text-xs font-semibold text-white hover:bg-pink-500 dark:hover:bg-pink-600 disabled:opacity-50 shadow-sm shadow-pink-200 dark:shadow-none"
                >
                  {submitting ? t.recordingButton : t.createFolderSubmit}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inter-Wallet Transfer Modal (F-08 / BR-07) */}
      <TransferModal
        open={showTransferModal}
        wallets={wallets}
        lang={lang}
        onClose={() => setShowTransferModal(false)}
        onSuccess={async () => {
          await Promise.all([fetchWallets(), fetchTransactions(), fetchBudget()]);
          setAnalyticsRefreshKey((k) => k + 1);
        }}
      />

      {/* Double-Check Move Transaction Modal (F-04 / BR-04) */}
      {moveTarget && (moveTarget.type === 'INCOME' || moveTarget.type === 'EXPENSE') && (() => {
        const sourceW = wallets.find((w) => w.id === moveTarget.walletId);
        const targetW = wallets.find((w) => w.id === moveTargetWalletId);
        const movePreview =
          sourceW && targetW
            ? computeMovePreview(sourceW.balance, targetW.balance, moveTarget.amount, moveTarget.type)
            : null;
        const isMoveOverdraft = movePreview?.isOverdraft ?? false;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl shadow-pink-500/15 dark:shadow-none border border-pink-100 dark:border-slate-800 space-y-4">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.moveModalTitle}</h3>
              {error && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t.moveModalDesc}{' '}
                <strong className="text-pink-600 dark:text-pink-400">
                  ฿{Number(moveTarget.amount).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                </strong>{' '}
                {t.fromFolder} <strong>{formatBilingualLabel(moveTarget.wallet?.name, lang)}</strong> {t.toFolder}
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t.targetFolderLabel}</label>
                <select
                  value={moveTargetWalletId}
                  onChange={(e) => {
                    setError('');
                    setMoveTargetWalletId(e.target.value);
                  }}
                  className="w-full rounded-2xl border border-pink-200 dark:border-slate-700 bg-pink-50/20 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-pink-400 dark:focus:border-pink-500 focus:outline-none"
                >
                  {wallets
                    .filter((w) => w.id !== moveTarget.walletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {formatBilingualLabel(w.name, lang)} (฿{w.balance.toFixed(2)})
                      </option>
                    ))}
                </select>
              </div>
              {sourceW && targetW && movePreview && (
                <div
                  className={`rounded-2xl p-3 text-xs space-y-1 ${
                    isMoveOverdraft
                      ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
                      : 'bg-pink-50 dark:bg-slate-800 border border-pink-100 dark:border-slate-700 text-pink-900 dark:text-slate-200'
                  }`}
                >
                  <p>
                    <strong>{formatBilingualLabel(sourceW.name, lang)}:</strong> ฿{sourceW.balance.toFixed(2)} &rarr; ฿{movePreview.sourceAfter.toFixed(2)}
                  </p>
                  <p>
                    <strong>{formatBilingualLabel(targetW.name, lang)}:</strong> ฿{targetW.balance.toFixed(2)} &rarr; ฿{movePreview.targetAfter.toFixed(2)}
                  </p>
                  {isMoveOverdraft && (
                    <p className="font-semibold text-rose-600 dark:text-rose-400 pt-1">{t.moveOverdraftWarning}</p>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMoveTarget(null);
                  }}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={submitting || !moveTargetWalletId || isMoveOverdraft}
                  onClick={handleConfirmMove}
                  className="rounded-2xl bg-teal-400 dark:bg-teal-500 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-500 dark:hover:bg-teal-600 disabled:opacity-50 shadow-sm shadow-teal-200 dark:shadow-none"
                >
                  {submitting ? t.movingButton : t.confirmMoveButton}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Double-Check Cancel Transaction Modal (F-04 / BR-05 / BR-05a / BR-06 / POL-02) */}
      {cancelTarget && (cancelTarget.type === 'INCOME' || cancelTarget.type === 'EXPENSE') && (() => {
        const sourceW = wallets.find((w) => w.id === cancelTarget.walletId);
        const cancelPreview = sourceW
          ? computeCancelPreview(sourceW.balance, cancelTarget.amount, cancelTarget.type)
          : null;
        const isCancelOverdraft = cancelPreview?.isOverdraft ?? false;
        const isCutoffExpired = !isWithin7Days(cancelTarget.transactionDate);
        const isWalletArchived = Boolean(cancelTarget.wallet?.isArchived || sourceW?.isArchived);
        const isCancelBlocked = isCancelOverdraft || isCutoffExpired || isWalletArchived;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl shadow-pink-500/15 dark:shadow-none border border-pink-100 dark:border-slate-800 space-y-4">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.cancelModalTitle}</h3>
              {error && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t.cancelModalDesc}{' '}
                <strong className="text-rose-600 dark:text-rose-400">
                  ฿{Number(cancelTarget.amount).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                </strong>{' '}
                {t.cancelModalSub}
              </p>
              {sourceW && cancelPreview && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-800 dark:text-rose-300 space-y-1">
                  <p>
                    <strong>{formatBilingualLabel(sourceW.name, lang)}:</strong> ฿{sourceW.balance.toFixed(2)} &rarr; ฿{cancelPreview.balanceAfter.toFixed(2)}
                  </p>
                  {isCancelOverdraft && (
                    <p className="font-semibold text-rose-600 dark:text-rose-400 pt-1">{t.cancelOverdraftWarning}</p>
                  )}
                  {isCutoffExpired && (
                    <p className="font-semibold text-rose-600 dark:text-rose-400 pt-1">{t.cancelWindowExpired}</p>
                  )}
                  {isWalletArchived && (
                    <p className="font-semibold text-rose-600 dark:text-rose-400 pt-1">{t.walletArchivedCancelWarning}</p>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setCancelTarget(null);
                  }}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.doNotCancel}
                </button>
                <button
                  type="button"
                  disabled={submitting || isCancelOverdraft || isCutoffExpired || isWalletArchived}
                  onClick={handleConfirmCancel}
                  className="rounded-2xl bg-rose-500 dark:bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600 dark:hover:bg-rose-700 disabled:opacity-50 shadow-sm shadow-rose-200 dark:shadow-none"
                >
                  {submitting ? t.cancellingButton : t.confirmCancelButton}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Double-Check Archive Modal (BR-06) */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl shadow-pink-500/15 dark:shadow-none border border-pink-100 dark:border-slate-800 space-y-4">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.archiveModalTitle}</h3>
            {error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t.archiveModalDesc} <strong>{formatBilingualLabel(archiveTarget.name, lang)}</strong>? {t.archiveModalSub}
            </p>
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-3 text-xs text-amber-800 dark:text-amber-300">
              {t.currentBalanceLabel}{' '}
              <strong>
                ฿{Number(archiveTarget.balance).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
              </strong>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setArchiveTarget(null);
                }}
                className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmArchive}
                className="rounded-2xl bg-amber-500 dark:bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-600 dark:hover:bg-amber-700 disabled:opacity-50 shadow-sm shadow-amber-200 dark:shadow-none"
              >
                {submitting ? t.archivingButton : t.confirmArchiveButton}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Double-Check Restore Modal (F-05 / BR-05 / TEST-10) */}
      {restoreTarget && (() => {
        const sourceW = wallets.find((w) => w.id === restoreTarget.walletId);
        const after = sourceW
          ? restoreTarget.type === 'EXPENSE'
            ? sourceW.balance - restoreTarget.amount
            : sourceW.balance + restoreTarget.amount
          : 0;
        const isOverdraftState = Boolean(
          sourceW && restoreTarget.type === 'EXPENSE' && sourceW.balance < restoreTarget.amount
        );
        const isRestoreExpired = Boolean(restoreTarget.cancelledAt && !isWithin7Days(restoreTarget.cancelledAt));
        const isRestoreBlocked = isOverdraftState || isRestoreExpired;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-7 shadow-2xl shadow-pink-500/15 dark:shadow-none border border-pink-100 dark:border-slate-800 space-y-4">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.restoreModalTitle}</h3>
              {error && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {t.restoreModalDesc}{' '}
                <strong className="text-teal-600 dark:text-teal-400">
                  ฿{Number(restoreTarget.amount).toLocaleString(lang === 'th' ? 'th-TH' : 'en-US', { minimumFractionDigits: 2 })}
                </strong>{' '}
                {t.backToFolder} <strong>{formatBilingualLabel(restoreTarget.wallet?.name, lang)}</strong>?
              </p>
              {sourceW && (
                <div
                  className={`rounded-2xl p-3 text-xs space-y-1 ${
                    isOverdraftState
                      ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
                      : 'bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900/60 text-teal-800 dark:text-teal-300'
                  }`}
                >
                  <p>
                    <strong>{formatBilingualLabel(sourceW.name, lang)}:</strong> ฿{sourceW.balance.toFixed(2)} &rarr; ฿{after.toFixed(2)}
                  </p>
                  {isOverdraftState && (
                    <p className="font-semibold text-rose-600 dark:text-rose-400">{t.restoreOverdraftWarning}</p>
                  )}
                  {isRestoreExpired && (
                    <p className="font-semibold text-rose-600 dark:text-rose-400">{t.restoreWindowExpired}</p>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setRestoreTarget(null);
                  }}
                  className="rounded-2xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={submitting || isOverdraftState || isRestoreExpired}
                  onClick={handleConfirmRestore}
                  className="rounded-2xl bg-teal-400 dark:bg-teal-500 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-500 dark:hover:bg-teal-600 disabled:opacity-50 shadow-sm shadow-teal-200 dark:shadow-none"
                >
                  {submitting ? t.restoringButton : t.confirmRestoreButton}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
