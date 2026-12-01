'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ChangeEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import {
  ArrowLeft,
  RefreshCw,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Plus,
  X,
  Save,
  Receipt,
  Paperclip,
  FileImage,
  ExternalLink,
} from 'lucide-react';

type Withdrawal = {
  id: string;
  bigo_id: string;
  withdrawal_at: string;
  amount: number;
  currency: string;
  status: string;
  bank_name: string | null;
  agency_code: string | null;
};

type Conversion = {
  withdrawal_id: string;
  withdrawal_local_date: string;
  usd_amount: number;
  usd_thb_rate: number;
  amount_thb: number;
  agreed_amount_thb: number | null;
  negotiation_note: string | null;
};

type PayoutTransaction = {
  id: string;
  withdrawal_id: string;
  payout_date: string;
  payout_currency: string;
  payout_amount: number;
  thb_lak_rate: number | null;
  amount_thb: number;
  source_account_id: string | null;
  recipient_account_id: string | null;
  recipient_bank: string | null;
  recipient_account_name: string | null;
  recipient_account_number: string | null;
  reference_no: string | null;
  slip_path: string | null;
  note: string | null;
  created_at: string;
};

type PayoutAccount = {
  id: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  account_currency: string;
  is_active: boolean;
  account_type: string | null;
  bigo_id: string | null;
  label: string | null;
};

type PayoutStatus = 'Unpaid' | 'Partial' | 'Paid';

const STORAGE_BUCKET = 'bigo-slips';
const MAX_SLIP_SIZE = 10 * 1024 * 1024;

function vientianeDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Vientiane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function localDate() {
  return vientianeDate(new Date().toISOString());
}

function money(value: number, currency = 'THB') {
  return (
    new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(value || 0)) +
    ' ' +
    currency
  );
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(value);
}

function localDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Asia/Vientiane',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ปัดลงหลักพันตามสูตร Excel =ROUNDDOWN(ยอด THB * Rate,-3)
function calculateLak(thb: number, rate: number) {
  return Math.floor((thb * rate) / 1000) * 1000;
}

// ยอดเป้าหมายเมื่อจ่ายเป็น THB: ตัดเศษสตางค์ลง
function calculateThbTarget(target: number) {
  return Math.floor(target + 0.0000001);
}

export default function PayoutPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userId, setUserId] = useState('');

  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [conversions, setConversions] = useState<Conversion[]>([]);
  const [transactions, setTransactions] = useState<PayoutTransaction[]>([]);
  const [accounts, setAccounts] = useState<PayoutAccount[]>([]);

  const [selectedId, setSelectedId] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [payoutDate, setPayoutDate] = useState(localDate());
  const [payoutCurrency, setPayoutCurrency] = useState('THB');
  const [payoutAmount, setPayoutAmount] = useState('');

  const [sourceAccountId, setSourceAccountId] = useState('');
  const [recipientAccountId, setRecipientAccountId] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [slipFile, setSlipFile] = useState<File | null>(null);

  const [thbLakRate, setThbLakRate] = useState<number | null>(null);
  const [rateLoading, setRateLoading] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setError('');

    const [withdrawalResult, conversionResult, payoutResult, accountResult] =
      await Promise.all([
        supabase
          .from('withdrawal_records')
          .select(
            'id,bigo_id,withdrawal_at,amount,currency,status,bank_name,agency_code'
          )
          .eq('status', 'completed')
          .order('withdrawal_at', { ascending: false }),

        supabase
          .from('withdrawal_conversions')
          .select(
            'withdrawal_id,withdrawal_local_date,usd_amount,usd_thb_rate,amount_thb,agreed_amount_thb,negotiation_note'
          ),

        supabase
          .from('payout_transactions')
          .select('*')
          .order('payout_date', { ascending: false }),

        supabase
          .from('payout_accounts')
          .select('*')
          .eq('is_active', true)
          .order('bank_name', { ascending: true }),
      ]);

    if (withdrawalResult.error) {
      setError('โหลดรายการถอนผิดพลาด: ' + withdrawalResult.error.message);
      return;
    }

    if (conversionResult.error) {
      setError(
        'โหลดข้อมูล Conversion ผิดพลาด: ' + conversionResult.error.message
      );
      return;
    }

    if (payoutResult.error) {
      setError('โหลดรายการจ่ายเงินผิดพลาด: ' + payoutResult.error.message);
      return;
    }

    if (accountResult.error) {
      setError('โหลดบัญชีธนาคารผิดพลาด: ' + accountResult.error.message);
      return;
    }

    const withdrawalRows = (withdrawalResult.data || []) as Withdrawal[];
    let conversionRows = (conversionResult.data || []) as Conversion[];

    const existingIds = new Set(
      conversionRows.map((item) => item.withdrawal_id)
    );

    const missingWithdrawals = withdrawalRows.filter(
      (item) =>
        !existingIds.has(item.id) &&
        Number(item.amount) > 0 &&
        Boolean(vientianeDate(item.withdrawal_at))
    );

    if (missingWithdrawals.length > 0) {
      const dates = Array.from(
        new Set(
          missingWithdrawals.map((item) => vientianeDate(item.withdrawal_at))
        )
      );

      const { data: rateRows, error: rateError } = await supabase
        .from('exchange_rates')
        .select('id,rate_date,usd_thb')
        .in('rate_date', dates);

      if (rateError) {
        setError(
          'อ่านอัตรา USD/THB เพื่อสร้าง Conversion ไม่สำเร็จ: ' +
            rateError.message
        );
      } else {
        const rateMap = new Map<string, { id: string; usd_thb: number }>();

        (rateRows || []).forEach((rate) => {
          const value = Number(rate.usd_thb);

          if (value > 0) {
            rateMap.set(rate.rate_date, {
              id: rate.id,
              usd_thb: value,
            });
          }
        });

        const newConversions = missingWithdrawals
          .map((withdrawal) => {
            const withdrawalDate = vientianeDate(withdrawal.withdrawal_at);
            const rate = rateMap.get(withdrawalDate);

            if (!rate) return null;

            const usdAmount = Number(withdrawal.amount);
            const amountThb = Number((usdAmount * rate.usd_thb).toFixed(2));

            return {
              withdrawal_id: withdrawal.id,
              withdrawal_local_date: withdrawalDate,
              usd_amount: usdAmount,
              usd_thb_rate: rate.usd_thb,
              amount_thb: amountThb,
              exchange_rate_id: rate.id,
            };
          })
          .filter((item) => item !== null);

        if (newConversions.length > 0) {
          const { error: insertConversionError } = await supabase
            .from('withdrawal_conversions')
            .insert(newConversions);

          if (insertConversionError) {
            setError(
              'สร้าง Conversion อัตโนมัติไม่สำเร็จ: ' +
                insertConversionError.message
            );
          } else {
            setMessage(
              `สร้าง Conversion อัตโนมัติสำเร็จ ${newConversions.length} รายการ`
            );
          }
        }
      }

      const { data: refreshedConversions, error: refreshError } = await supabase
        .from('withdrawal_conversions')
        .select(
          'withdrawal_id,withdrawal_local_date,usd_amount,usd_thb_rate,amount_thb,agreed_amount_thb,negotiation_note'
        );

      if (refreshError) {
        setError(
          'โหลด Conversion หลังแปลงยอดไม่สำเร็จ: ' + refreshError.message
        );
      } else {
        conversionRows = (refreshedConversions || []) as Conversion[];
      }
    }

    setWithdrawals(withdrawalRows);
    setConversions(conversionRows);
    setTransactions((payoutResult.data || []) as PayoutTransaction[]);
    setAccounts((accountResult.data || []) as PayoutAccount[]);
  }, [supabase]);

  useEffect(() => {
    async function initialize() {
      setLoading(true);

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace('/login');
        return;
      }

      setUserId(user.id);

      const { data: profile, error: profileError } = await supabase
        .from('admin_profiles')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle();

      if (profileError || !profile?.is_admin) {
        router.replace('/');
        return;
      }

      setIsAdmin(true);
      await loadData();
      setLoading(false);
    }

    initialize();
  }, [router, supabase, loadData]);

  useEffect(() => {
    let cancelled = false;

    async function loadRate() {
      setThbLakRate(null);

      if (payoutCurrency !== 'LAK' || !payoutDate) return;

      setRateLoading(true);

      const { data, error: rateError } = await supabase
        .from('exchange_rates')
        .select('rate_date,thb_lak')
        .eq('rate_date', payoutDate)
        .maybeSingle();

      if (!cancelled) {
        if (rateError) {
          setError('อ่านอัตราแลกเปลี่ยนไม่สำเร็จ: ' + rateError.message);
          setThbLakRate(null);
        } else if (data?.thb_lak && Number(data.thb_lak) > 0) {
          setThbLakRate(Number(data.thb_lak));
        } else {
          setThbLakRate(null);
        }

        setRateLoading(false);
      }
    }

    loadRate();

    return () => {
      cancelled = true;
    };
  }, [payoutCurrency, payoutDate, supabase]);

  const conversionMap = useMemo(() => {
    const map = new Map<string, Conversion>();
    conversions.forEach((item) => map.set(item.withdrawal_id, item));
    return map;
  }, [conversions]);

  const payoutMap = useMemo(() => {
    const map = new Map<string, PayoutTransaction[]>();

    transactions.forEach((item) => {
      const current = map.get(item.withdrawal_id) || [];
      current.push(item);
      map.set(item.withdrawal_id, current);
    });

    return map;
  }, [transactions]);

  function getPayoutSummary(withdrawal: Withdrawal) {
    const conversion = conversionMap.get(withdrawal.id);

    const originalTarget = Number(
      conversion?.agreed_amount_thb ?? conversion?.amount_thb ?? 0
    );

    const items = payoutMap.get(withdrawal.id) || [];

    const paid = items.reduce(
      (sum, item) => sum + Number(item.amount_thb || 0),
      0
    );

    // ถ้ามีประวัติการจ่าย THB ให้ใช้เป้าหมายแบบจำนวนเต็ม
    // เช่น 1,118.70 THB จะถือว่าเป้าหมายจ่ายจริงคือ 1,118 THB
    const hasThbPayout = items.some((item) => item.payout_currency === 'THB');

    const target = hasThbPayout
      ? calculateThbTarget(originalTarget)
      : originalTarget;

    const remaining = Math.max(0, target - paid);

    let status: PayoutStatus = 'Unpaid';

    if (target > 0 && remaining <= 0.000001) {
      status = 'Paid';
    } else if (paid > 0) {
      status = 'Partial';
    }

    return {
      conversion,
      target,
      originalTarget,
      paid,
      remaining,
      status,
      items,
      hasThbPayout,
    };
  }

  const selectedWithdrawal = withdrawals.find((item) => item.id === selectedId);

  const selectedSummary = selectedWithdrawal
    ? getPayoutSummary(selectedWithdrawal)
    : null;

  const sourceAccounts = accounts.filter(
    (account) =>
      account.account_type === 'source' &&
      account.account_currency === payoutCurrency
  );

  const recipientAccounts = accounts.filter(
    (account) =>
      account.account_type === 'recipient' &&
      account.account_currency === payoutCurrency &&
      (!selectedWithdrawal ||
        !account.bigo_id ||
        account.bigo_id.toLowerCase() ===
          selectedWithdrawal.bigo_id.toLowerCase())
  );

  const filteredWithdrawals = withdrawals.filter((withdrawal) => {
    const summary = getPayoutSummary(withdrawal);

    const matchesStatus =
      filterStatus === 'all' || summary.status === filterStatus;

    const searchText = search.trim().toLowerCase();

    const matchesSearch =
      !searchText ||
      withdrawal.bigo_id.toLowerCase().includes(searchText) ||
      (withdrawal.bank_name || '').toLowerCase().includes(searchText) ||
      (withdrawal.agency_code || '').toLowerCase().includes(searchText);

    return matchesStatus && matchesSearch;
  });

  const totals = useMemo(() => {
    let target = 0;
    let paid = 0;
    let remaining = 0;

    withdrawals.forEach((withdrawal) => {
      const summary = getPayoutSummary(withdrawal);
      target += summary.target;
      paid += summary.paid;
      remaining += summary.remaining;
    });

    return { target, paid, remaining };
  }, [withdrawals, conversionMap, payoutMap]);

  const enteredAmount = Number(payoutAmount || 0);

  const calculatedLak =
    payoutCurrency === 'LAK' && thbLakRate && enteredAmount > 0
      ? calculateLak(enteredAmount, thbLakRate)
      : 0;

  // THB จ่ายได้สูงสุดเป็นจำนวนเต็ม ไม่เกินยอดคงเหลือที่ปัดลง
  const maxThbPayment = selectedSummary
    ? Math.floor(selectedSummary.remaining + 0.0000001)
    : 0;

  function openPayoutForm() {
    if (!selectedWithdrawal || !selectedSummary) return;

    setPayoutDate(localDate());
    setPayoutCurrency('THB');
    setPayoutAmount('');
    setSourceAccountId('');
    setRecipientAccountId('');
    setReferenceNo('');
    setNote('');
    setSlipFile(null);
    setMessage('');
    setError('');
    setShowForm(true);
  }

  function changeCurrency(currency: string) {
    setPayoutCurrency(currency);
    setPayoutAmount('');
    setSourceAccountId('');
    setRecipientAccountId('');
  }

  function handleSlipChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;

    if (!file) {
      setSlipFile(null);
      return;
    }

    const isAllowed =
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      /\.(jpg|jpeg|png|webp|gif|pdf)$/i.test(file.name);

    if (!isAllowed) {
      setError('รองรับเฉพาะไฟล์รูปภาพหรือ PDF เท่านั้น');
      event.target.value = '';
      setSlipFile(null);
      return;
    }

    if (file.size > MAX_SLIP_SIZE) {
      setError('ไฟล์สลิปมีขนาดเกิน 10 MB กรุณาเลือกไฟล์ใหม่');
      event.target.value = '';
      setSlipFile(null);
      return;
    }

    setError('');
    setSlipFile(file);
  }

  async function handleOpenSlip(path: string | null) {
    if (!path) {
      setError('รายการนี้ไม่มีไฟล์สลิป');
      return;
    }

    const newWindow = window.open('', '_blank');

    if (!newWindow) {
      setError('Browser บล็อกหน้าต่างเปิดสลิป กรุณาอนุญาต Pop-ups');
      return;
    }

    newWindow.opener = null;
    newWindow.document.title = 'กำลังเปิดสลิป...';

    const { data, error: signedUrlError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(path, 300);

    if (signedUrlError || !data?.signedUrl) {
      newWindow.close();
      setError(
        'เปิดสลิปไม่สำเร็จ: ' +
          (signedUrlError?.message || 'ไม่สามารถสร้างลิงก์ได้')
      );
      return;
    }

    newWindow.location.href = data.signedUrl;
  }

  async function handleSavePayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedWithdrawal || !selectedSummary) {
      setError('กรุณาเลือกรายการถอนก่อน');
      return;
    }

    const amount = Number(payoutAmount);

    if (!payoutDate) {
      setError('กรุณาเลือกวันที่จ่าย');
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setError('กรุณากรอกยอด THB ให้ถูกต้อง');
      return;
    }

    // การจ่าย THB ต้องเป็นจำนวนเต็มเท่านั้น
    if (payoutCurrency === 'THB' && !Number.isInteger(amount)) {
      setError('การจ่าย THB ต้องกรอกเป็นจำนวนเต็ม ไม่มีเศษสตางค์');
      return;
    }

    if (payoutCurrency === 'THB' && amount > maxThbPayment) {
      setError(`ยอดจ่าย THB สูงสุดคือ ${formatNumber(maxThbPayment)} THB`);
      return;
    }

    if (
      payoutCurrency === 'LAK' &&
      amount > selectedSummary.remaining + 0.000001
    ) {
      setError(
        'ยอด THB ที่กรอกเกินยอดคงเหลือ ' + money(selectedSummary.remaining)
      );
      return;
    }

    if (!sourceAccountId) {
      setError('กรุณาเลือกบัญชีต้นทาง');
      return;
    }

    const sourceAccount = sourceAccounts.find(
      (account) => account.id === sourceAccountId
    );

    const recipientAccount = recipientAccountId
      ? recipientAccounts.find((account) => account.id === recipientAccountId)
      : null;

    if (!sourceAccount) {
      setError('ไม่พบบัญชีต้นทาง กรุณารีเฟรชข้อมูล');
      return;
    }

    if (recipientAccountId && !recipientAccount) {
      setError('ไม่พบบัญชีผู้รับที่เลือก กรุณารีเฟรชข้อมูล');
      return;
    }

    if (slipFile) {
      const isAllowed =
        slipFile.type.startsWith('image/') ||
        slipFile.type === 'application/pdf' ||
        /\.(jpg|jpeg|png|webp|gif|pdf)$/i.test(slipFile.name);

      if (!isAllowed) {
        setError('รองรับเฉพาะไฟล์รูปภาพหรือ PDF เท่านั้น');
        return;
      }

      if (slipFile.size > MAX_SLIP_SIZE) {
        setError('ไฟล์สลิปมีขนาดเกิน 10 MB');
        return;
      }
    }

    let amountThb = amount;
    let actualPayoutAmount = amount;
    let rateSnapshot: number | null = null;

    if (payoutCurrency === 'LAK') {
      if (!thbLakRate || thbLakRate <= 0) {
        setError(
          'ไม่พบอัตรา THB/LAK ของวันที่จ่าย กรุณาบันทึกเรตของวันที่นี้ก่อน'
        );
        return;
      }

      rateSnapshot = thbLakRate;
      actualPayoutAmount = calculateLak(amount, thbLakRate);

      if (actualPayoutAmount <= 0) {
        setError('ยอด THB น้อยเกินไป ไม่สามารถคำนวณยอด LAK ได้');
        return;
      }

      // หัก THB เต็มจำนวนที่ผู้ใช้กรอก ไม่คำนวณย้อนกลับจาก LAK
      amountThb = amount;
    }

    if (payoutCurrency === 'THB') {
      actualPayoutAmount = amount;
      amountThb = amount;
    }

    if (selectedSummary.remaining <= 0.000001) {
      setError('รายการนี้จ่ายครบแล้ว ไม่สามารถบันทึกเพิ่มได้');
      return;
    }

    setSaving(true);
    setError('');
    setMessage('');

    let uploadedSlipPath: string | null = null;

    if (slipFile) {
      const safeFileName = slipFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');

      uploadedSlipPath =
        `payout-slips/${selectedWithdrawal.id}/` +
        `${Date.now()}-${safeFileName}`;

      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(uploadedSlipPath, slipFile, {
          contentType: slipFile.type || undefined,
          upsert: false,
        });

      if (uploadError) {
        setError('อัปโหลดสลิปไม่สำเร็จ: ' + uploadError.message);
        setSaving(false);
        return;
      }
    }

    const payload = {
      withdrawal_id: selectedWithdrawal.id,
      payout_date: payoutDate,
      payout_currency: payoutCurrency,
      payout_amount: actualPayoutAmount,
      thb_lak_rate: rateSnapshot,
      amount_thb: amountThb,
      source_account_id: sourceAccount.id,
      recipient_account_id: recipientAccount?.id ?? null,
      recipient_bank: recipientAccount?.bank_name ?? null,
      recipient_account_name: recipientAccount?.account_name ?? null,
      recipient_account_number: recipientAccount?.account_number ?? null,
      reference_no: referenceNo.trim() || null,
      slip_path: uploadedSlipPath,
      note: note.trim() || null,
      created_by: userId,
    };

    const { error: insertError } = await supabase
      .from('payout_transactions')
      .insert(payload);

    if (insertError) {
      if (uploadedSlipPath) {
        await supabase.storage.from(STORAGE_BUCKET).remove([uploadedSlipPath]);
      }

      setError('บันทึกรายการจ่ายไม่สำเร็จ: ' + insertError.message);
      setSaving(false);
      return;
    }

    setShowForm(false);
    setSlipFile(null);
    setMessage('บันทึกรายการจ่ายเงินเรียบร้อยแล้ว');

    await loadData();
    setSaving(false);
  }

  const selectedHistory = selectedWithdrawal
    ? payoutMap.get(selectedWithdrawal.id) || []
    : [];

  if (loading) {
    return (
      <div className="loading-page">
        <RefreshCw className="spin" size={25} />
        <p>กำลังโหลดข้อมูล Payout...</p>
      </div>
    );
  }

  if (!isAdmin) return null;

  return (
    <main className="payout-page">
      <header className="page-header">
        <div>
          <button className="back-button" onClick={() => router.push('/')}>
            <ArrowLeft size={17} />
            Dashboard
          </button>

          <div className="page-title">
            <div className="title-icon">
              <Wallet size={25} />
            </div>
            <div>
              <h1>Payout Management</h1>
              <p>ระบบจัดการยอดจ่ายเงิน BIGO</p>
            </div>
          </div>
        </div>

        <button className="refresh-button" onClick={loadData}>
          <RefreshCw size={16} />
          รีเฟรชข้อมูล
        </button>
      </header>

      {message && (
        <div className="success-message">
          <CheckCircle2 size={18} />
          {message}
          <button onClick={() => setMessage('')}>
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div className="error-message">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button onClick={() => setError('')}>
            <X size={16} />
          </button>
        </div>
      )}

      <section className="stats-grid">
        <div className="stat-card">
          <span>ยอดเป้าหมายจ่ายทั้งหมด</span>
          <strong>{money(totals.target)}</strong>
        </div>
        <div className="stat-card">
          <span>จ่ายแล้วทั้งหมด</span>
          <strong className="green-text">{money(totals.paid)}</strong>
        </div>
        <div className="stat-card">
          <span>ยอดคงเหลือ</span>
          <strong className="orange-text">{money(totals.remaining)}</strong>
        </div>
        <div className="stat-card">
          <span>รายการถอน Completed</span>
          <strong>{withdrawals.length}</strong>
        </div>
      </section>

      <section className="main-card">
        <div className="section-heading">
          <div>
            <h2>รายการถอน BIGO</h2>
            <p>แสดงรายการ completed และข้อมูล Conversion</p>
          </div>
        </div>

        <div className="filters">
          <input
            className="search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหา BIGO ID, ธนาคาร หรือ Agency..."
          />

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="all">ทุกสถานะการจ่าย</option>
            <option value="Unpaid">Unpaid - ยังไม่จ่าย</option>
            <option value="Partial">Partial - จ่ายบางส่วน</option>
            <option value="Paid">Paid - จ่ายครบแล้ว</option>
          </select>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>BIGO ID</th>
                <th>วันที่ถอน</th>
                <th>ยอด USD</th>
                <th>ยอด THB</th>
                <th>ยอดตกลงจ่าย</th>
                <th>จ่ายแล้ว</th>
                <th>คงเหลือ</th>
                <th>สถานะจ่าย</th>
              </tr>
            </thead>
            <tbody>
              {filteredWithdrawals.map((withdrawal) => {
                const summary = getPayoutSummary(withdrawal);

                return (
                  <tr
                    key={withdrawal.id}
                    className={
                      selectedId === withdrawal.id ? 'selected-row' : ''
                    }
                    onClick={() => {
                      setSelectedId(withdrawal.id);
                      setError('');
                    }}
                  >
                    <td>
                      <strong>{withdrawal.bigo_id}</strong>
                      <small>{withdrawal.agency_code || '-'}</small>
                    </td>
                    <td>{localDateTime(withdrawal.withdrawal_at)}</td>
                    <td>{money(Number(withdrawal.amount), 'USD')}</td>
                    <td>
                      {summary.conversion ? (
                        money(Number(summary.conversion.amount_thb))
                      ) : (
                        <span className="missing">ยังไม่แปลง</span>
                      )}
                    </td>
                    <td>
                      {summary.target > 0 ? (
                        money(summary.target)
                      ) : (
                        <span className="missing">ไม่มี Conversion</span>
                      )}
                    </td>
                    <td>{money(summary.paid)}</td>
                    <td className="orange-text">{money(summary.remaining)}</td>
                    <td>
                      <span
                        className={'status ' + summary.status.toLowerCase()}
                      >
                        {summary.status}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {filteredWithdrawals.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty-cell">
                    ไม่พบรายการถอนตามเงื่อนไข
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedWithdrawal && selectedSummary && (
        <section className="detail-card">
          <div className="detail-heading">
            <div>
              <h2>รายละเอียดการจ่าย</h2>
              <p>BIGO ID: {selectedWithdrawal.bigo_id}</p>
            </div>
            <button
              className="primary-button"
              onClick={openPayoutForm}
              disabled={
                selectedSummary.remaining <= 0.000001 ||
                !selectedSummary.conversion
              }
            >
              <Plus size={17} />
              บันทึกการจ่ายเงิน
            </button>
          </div>

          {!selectedSummary.conversion && (
            <div className="warning-message">
              <AlertCircle size={18} />
              รายการนี้ยังไม่มี Conversion USD → THB จึงยังไม่สามารถจ่ายได้
            </div>
          )}

          <div className="detail-grid">
            <div>
              <span>ยอดถอนต้นฉบับ</span>
              <strong>{money(Number(selectedWithdrawal.amount), 'USD')}</strong>
            </div>
            <div>
              <span>อัตรา USD / THB</span>
              <strong>
                {selectedSummary.conversion
                  ? Number(selectedSummary.conversion.usd_thb_rate).toFixed(4)
                  : '-'}
              </strong>
            </div>
            <div>
              <span>ยอดแปลงมาตรฐาน</span>
              <strong>
                {money(Number(selectedSummary.conversion?.amount_thb || 0))}
              </strong>
            </div>
            <div>
              <span>ยอดเป้าหมายจ่าย</span>
              <strong>{money(selectedSummary.target)}</strong>
            </div>
            <div>
              <span>จ่ายสะสมแล้ว</span>
              <strong className="green-text">
                {money(selectedSummary.paid)}
              </strong>
            </div>
            <div>
              <span>ยอดคงเหลือ</span>
              <strong className="orange-text">
                {money(selectedSummary.remaining)}
              </strong>
            </div>
          </div>

          {selectedSummary.hasThbPayout && (
            <div className="negotiation-note">
              รายการนี้จ่ายเป็น THB แล้ว ระบบจึงใช้ยอดเป้าหมายแบบจำนวนเต็ม
              โดยตัดเศษสตางค์ลง
            </div>
          )}

          {selectedSummary.conversion?.negotiation_note && (
            <div className="negotiation-note">
              หมายเหตุยอดตกลง: {selectedSummary.conversion.negotiation_note}
            </div>
          )}

          <div className="history-heading">
            <Receipt size={19} />
            ประวัติการจ่ายเงิน
          </div>

          {selectedHistory.length === 0 ? (
            <p className="no-history">ยังไม่มีรายการจ่ายเงิน</p>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>วันที่จ่าย</th>
                    <th>ยอดจ่ายจริง</th>
                    <th>เรต THB/LAK</th>
                    <th>มูลค่า THB</th>
                    <th>บัญชีผู้รับ</th>
                    <th>สลิป</th>
                    <th>เลขอ้างอิง</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedHistory
                    .slice()
                    .sort((a, b) => b.payout_date.localeCompare(a.payout_date))
                    .map((item) => (
                      <tr key={item.id}>
                        <td>{item.payout_date}</td>
                        <td>
                          {money(
                            Number(item.payout_amount),
                            item.payout_currency
                          )}
                        </td>
                        <td>
                          {item.thb_lak_rate
                            ? formatNumber(Number(item.thb_lak_rate))
                            : '-'}
                        </td>
                        <td>{money(Number(item.amount_thb))}</td>
                        <td>
                          {item.recipient_bank || '-'}
                          <small>{item.recipient_account_name || ''}</small>
                        </td>
                        <td>
                          {item.slip_path ? (
                            <button
                              type="button"
                              className="slip-open-button"
                              onClick={() => handleOpenSlip(item.slip_path)}
                            >
                              <ExternalLink size={14} />
                              เปิดสลิป
                            </button>
                          ) : (
                            <span className="missing">ไม่มีสลิป</span>
                          )}
                        </td>
                        <td>{item.reference_no || '-'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {showForm && selectedWithdrawal && selectedSummary && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <div>
                <h2>บันทึกการจ่ายเงิน</h2>
                <p>BIGO ID: {selectedWithdrawal.bigo_id}</p>
              </div>
              <button
                className="close-button"
                onClick={() => setShowForm(false)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-balance">
              <span>ยอดคงเหลือที่สามารถจ่ายได้</span>
              <strong>{money(selectedSummary.remaining)}</strong>
              {payoutCurrency === 'THB' && (
                <small>
                  จ่ายเป็น THB ได้สูงสุด {formatNumber(maxThbPayment)} บาท
                  (ตัดเศษสตางค์ลง)
                </small>
              )}
            </div>

            <form onSubmit={handleSavePayout}>
              <div className="form-grid">
                <div className="form-group">
                  <label>วันที่จ่าย *</label>
                  <input
                    type="date"
                    required
                    value={payoutDate}
                    onChange={(e) => setPayoutDate(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>สกุลเงินที่จ่าย *</label>
                  <select
                    value={payoutCurrency}
                    onChange={(e) => changeCurrency(e.target.value)}
                  >
                    <option value="THB">THB - บาท</option>
                    <option value="LAK">LAK - กีบ</option>
                  </select>
                </div>

                <div className="form-group full">
                  <label>
                    {payoutCurrency === 'LAK'
                      ? 'ยอด THB ที่ต้องการนำไปแปลง *'
                      : 'ยอดจ่าย THB *'}
                  </label>
                  <input
                    type="number"
                    min={payoutCurrency === 'THB' ? '1' : '0.01'}
                    max={
                      payoutCurrency === 'THB'
                        ? maxThbPayment
                        : selectedSummary.remaining
                    }
                    step={payoutCurrency === 'THB' ? '1' : '0.01'}
                    required
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    placeholder="กรอกยอด THB"
                  />
                  {payoutCurrency === 'THB' ? (
                    <small className="field-hint">
                      จ่ายเป็นจำนวนเต็มเท่านั้น เช่น ยอด 1,118.70 ให้กรอก 1,118
                    </small>
                  ) : (
                    <small className="field-hint">
                      กรอกยอด THB แล้วระบบจะคำนวณยอด LAK ให้อัตโนมัติ
                    </small>
                  )}
                </div>

                {payoutCurrency === 'LAK' && (
                  <div className="calculation-panel full">
                    <div className="calculation-row">
                      <span>ยอด THB ที่กรอก</span>
                      <strong>{money(enteredAmount)}</strong>
                    </div>
                    <div className="calculation-row">
                      <span>Rate ของวันที่ {payoutDate}</span>
                      <strong>
                        {rateLoading
                          ? 'กำลังตรวจสอบ...'
                          : thbLakRate
                          ? `1 THB = ${formatNumber(thbLakRate)} LAK`
                          : 'ไม่พบ Rate'}
                      </strong>
                    </div>
                    <div className="calculation-row result-row">
                      <span>ยอด LAK หลังปัดลงหลักพัน</span>
                      <strong>
                        {calculatedLak > 0
                          ? `${formatNumber(calculatedLak)} LAK`
                          : '-'}
                      </strong>
                    </div>
                    {thbLakRate && enteredAmount > 0 && (
                      <p className="formula-note">
                        สูตร: ROUNDDOWN({enteredAmount} × {thbLakRate}, -3)
                      </p>
                    )}
                    {!rateLoading && !thbLakRate && (
                      <p className="red-text">
                        ไม่พบเรตของวันนี้ กรุณาบันทึกเรตในหน้า Rates ก่อน
                      </p>
                    )}
                  </div>
                )}

                <div className="form-group full">
                  <label>บัญชีต้นทาง *</label>
                  <select
                    required
                    value={sourceAccountId}
                    onChange={(e) => setSourceAccountId(e.target.value)}
                  >
                    <option value="">เลือกบัญชีต้นทาง</option>
                    {sourceAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.label || account.bank_name} -{' '}
                        {account.account_name} ({account.account_currency})
                      </option>
                    ))}
                  </select>
                  {sourceAccounts.length === 0 && (
                    <small className="red-text">
                      ไม่พบบัญชีต้นทางสกุล {payoutCurrency}{' '}
                      กรุณาเพิ่มบัญชีที่หน้า Payout Accounts
                    </small>
                  )}
                </div>

                <div className="form-group full">
                  <label>บัญชีผู้รับเงิน (ไม่บังคับ)</label>
                  <select
                    value={recipientAccountId}
                    onChange={(e) => setRecipientAccountId(e.target.value)}
                  >
                    <option value="">ไม่ระบุบัญชีผู้รับเงิน</option>
                    {recipientAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.label || account.bank_name} -{' '}
                        {account.account_name} ({account.account_currency})
                        {account.bigo_id ? ` - ${account.bigo_id}` : ''}
                      </option>
                    ))}
                  </select>
                  {recipientAccounts.length === 0 && (
                    <small className="field-hint">
                      ไม่มีบัญชีผู้รับที่บันทึกไว้ สามารถจ่ายเงินและบันทึกต่อได้
                    </small>
                  )}
                </div>

                <div className="form-group full">
                  <label>เลขอ้างอิงธุรกรรม</label>
                  <input
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="เลขอ้างอิงจากธนาคาร (ถ้ามี)"
                  />
                </div>

                <div className="form-group full">
                  <label>แนบสลิปการจ่ายเงิน (ไม่บังคับ)</label>
                  <div className="slip-upload-box">
                    <input
                      id="payout-slip"
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleSlipChange}
                      disabled={saving}
                    />
                    <label htmlFor="payout-slip" className="slip-upload-label">
                      <Paperclip size={18} />
                      เลือกรูปภาพหรือ PDF
                    </label>
                    {slipFile && (
                      <div className="selected-slip">
                        <FileImage size={17} />
                        <span>{slipFile.name}</span>
                        <button
                          type="button"
                          onClick={() => setSlipFile(null)}
                          disabled={saving}
                          aria-label="ลบไฟล์ที่เลือก"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                  <small className="field-hint">
                    รองรับ JPG, PNG, WEBP และ PDF ขนาดไม่เกิน 10 MB
                  </small>
                </div>

                <div className="form-group full">
                  <label>หมายเหตุ</label>
                  <textarea
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="รายละเอียดเพิ่มเติม"
                  />
                </div>
              </div>

              {payoutCurrency === 'THB' && enteredAmount > 0 && (
                <div className="preview-panel">
                  <span>ยอด THB ที่จะหักจากยอดคงเหลือ</span>
                  <strong>{money(enteredAmount)}</strong>
                  {Number.isInteger(enteredAmount) && (
                    <small>
                      หลังบันทึก ระบบจะคำนวณยอดคงเหลือจากเป้าหมาย THB
                      แบบจำนวนเต็ม
                    </small>
                  )}
                </div>
              )}

              {error && (
                <div className="form-error">
                  <AlertCircle size={17} />
                  {error}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-button"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={
                    saving ||
                    rateLoading ||
                    (payoutCurrency === 'LAK' &&
                      (!thbLakRate || calculatedLak <= 0))
                  }
                >
                  {saving ? (
                    <RefreshCw size={17} className="spin" />
                  ) : (
                    <Save size={17} />
                  )}
                  {saving ? 'กำลังบันทึก...' : 'ยืนยันบันทึกการจ่าย'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx>{`
        .payout-page { max-width:1500px; margin:auto; padding:28px; color:#172033; }
        .page-header,.section-heading,.detail-heading { display:flex; align-items:center; justify-content:space-between; gap:18px; }
        .page-header { margin-bottom:22px; }
        .back-button,.refresh-button { display:inline-flex; align-items:center; gap:8px; padding:9px 13px; border:1px solid #dce2eb; background:white; color:#344054; border-radius:8px; cursor:pointer; font-weight:600; }
        .page-title { display:flex; align-items:center; gap:13px; margin-top:15px; }
        .title-icon { width:48px; height:48px; display:grid; place-items:center; background:#e9eaff; color:#5145cd; border-radius:13px; }
        h1 { margin:0; font-size:25px; }
        .page-title p,.section-heading p,.detail-heading p { margin:5px 0 0; color:#8490a2; font-size:13px; }
        .stats-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin-bottom:20px; }
        .stat-card,.main-card,.detail-card { background:white; border:1px solid #e8ebf1; border-radius:12px; padding:18px; }
        .stat-card span,.detail-grid span { display:block; color:#8490a2; font-size:12px; margin-bottom:8px; }
        .stat-card strong { font-size:21px; }
        .green-text { color:#168451!important; }
        .orange-text { color:#c47b25!important; }
        .red-text { color:#c03939!important; }
        .main-card,.detail-card { border-radius:13px; padding:21px; margin-bottom:20px; }
        h2 { margin:0; font-size:19px; }
        .filters { display:flex; gap:10px; margin:18px 0; }
        .search-input { flex:1; }
        .filters input,.filters select,.form-group input,.form-group select,.form-group textarea { border:1px solid #dce2eb; border-radius:8px; padding:10px 11px; background:white; color:#172033; font-size:13px; min-width:0; }
        .table-wrapper { overflow-x:auto; margin-top:15px; }
        table { width:100%; border-collapse:collapse; min-width:900px; }
        th { background:#f8f9fc; color:#697586; text-align:left; padding:12px; font-size:12px; white-space:nowrap; }
        td { padding:13px 12px; border-bottom:1px solid #edf0f4; font-size:13px; white-space:nowrap; }
        td strong,td small { display:block; }
        td small { color:#8490a2; margin-top:4px; }
        tbody tr { cursor:pointer; }
        tbody tr:hover { background:#f8f9ff; }
        .selected-row { background:#f0efff; }
        .status { display:inline-block; border-radius:20px; padding:5px 9px; font-size:11px; font-weight:700; }
        .status.unpaid { background:#fff1e4; color:#b56b16; }
        .status.partial { background:#e8f2ff; color:#2876c7; }
        .status.paid { background:#e6f7ed; color:#218653; }
        .missing { color:#c03939; }
        .empty-cell { text-align:center; color:#98a2b3; padding:35px; }
        .primary-button { display:inline-flex; justify-content:center; align-items:center; gap:8px; border:0; border-radius:8px; padding:11px 15px; background:#5145cd; color:white; font-weight:650; cursor:pointer; }
        .primary-button:disabled { opacity:.5; cursor:not-allowed; }
        .detail-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:13px; margin-top:20px; }
        .detail-grid>div { background:#f8f9fc; border-radius:9px; padding:14px; }
        .detail-grid strong { font-size:17px; }
        .history-heading { display:flex; align-items:center; gap:9px; font-weight:700; margin-top:25px; }
        .no-history { color:#98a2b3; font-size:13px; padding:10px 0; }
        .negotiation-note { margin-top:13px; padding:11px; border-radius:8px; background:#fff8e8; color:#8a641f; font-size:13px; }
        .warning-message,.success-message,.error-message { display:flex; align-items:center; gap:9px; padding:12px 14px; border-radius:8px; margin:14px 0; font-size:13px; }
        .warning-message { background:#fff8e8; color:#946c20; }
        .success-message { background:#e8f8ef; color:#18794e; }
        .error-message { background:#fff0f0; color:#b42318; }
        .success-message button,.error-message button { margin-left:auto; border:0; background:transparent; color:inherit; cursor:pointer; }
        .slip-open-button { display:inline-flex; align-items:center; gap:5px; border:1px solid #d9d5ff; border-radius:7px; padding:6px 9px; background:#f5f4ff; color:#5145cd; font-size:12px; font-weight:600; cursor:pointer; }
        .slip-upload-box { border:1px dashed #c9c5e9; border-radius:9px; padding:13px; background:#fafaff; }
        .slip-upload-box input[type='file'] { display:none; }
        .slip-upload-label { display:inline-flex; align-items:center; gap:8px; color:#5145cd; font-size:13px; font-weight:650; cursor:pointer; }
        .selected-slip { display:flex; align-items:center; gap:8px; margin-top:12px; padding:9px; border-radius:7px; background:#f0efff; color:#5145cd; font-size:12px; }
        .selected-slip span { flex:1; overflow-wrap:anywhere; }
        .selected-slip button { border:0; background:transparent; color:#5145cd; cursor:pointer; }
        .modal-overlay { position:fixed; inset:0; background:rgba(15,23,42,.5); display:flex; justify-content:center; align-items:center; padding:18px; z-index:100; overflow-y:auto; }
        .modal { width:100%; max-width:650px; background:white; border-radius:14px; padding:23px; max-height:94vh; overflow-y:auto; }
        .modal-header { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:18px; }
        .modal-header p { color:#8490a2; font-size:13px; margin:5px 0 0; }
        .close-button { border:0; background:#f2f4f7; border-radius:8px; width:34px; height:34px; cursor:pointer; }
        .modal-balance,.preview-panel,.calculation-panel { background:#f5f4ff; border:1px solid #e4e0ff; padding:13px; border-radius:9px; margin-bottom:17px; }
        .modal-balance span,.preview-panel span { display:block; color:#77718f; font-size:12px; margin-bottom:5px; }
        .modal-balance strong,.preview-panel strong { color:#5145cd; font-size:18px; }
        .modal-balance small,.preview-panel small { display:block; color:#77718f; font-size:11px; margin-top:6px; }
        .form-grid { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        .form-group { display:flex; flex-direction:column; gap:7px; }
        .form-group.full { grid-column:1/-1; }
        .form-group label { font-size:13px; font-weight:650; color:#344054; }
        .form-group input,.form-group select,.form-group textarea { width:100%; box-sizing:border-box; }
        .field-hint { color:#77718f; font-size:12px; }
        .calculation-panel { margin-top:0; }
        .calculation-row { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:7px 0; font-size:13px; }
        .calculation-row span { color:#77718f; }
        .calculation-row strong { text-align:right; }
        .result-row { border-top:1px solid #ded9ff; margin-top:6px; padding-top:13px; }
        .result-row strong { color:#168451; font-size:19px; }
        .formula-note { color:#77718f; font-size:11px; margin:8px 0 0; }
        .form-error { display:flex; gap:8px; align-items:center; padding:11px; border-radius:8px; margin-top:14px; background:#fff0f0; color:#b42318; font-size:13px; }
        .modal-actions { display:flex; justify-content:flex-end; gap:9px; margin-top:20px; }
        .cancel-button { border:1px solid #dce2eb; background:white; color:#475467; border-radius:8px; padding:10px 16px; cursor:pointer; }
        .loading-page { min-height:70vh; display:flex; flex-direction:column; justify-content:center; align-items:center; gap:12px; color:#667085; }
        .spin { animation:spin 1s linear infinite; }
        @keyframes spin { to { transform:rotate(360deg); } }
        @media(max-width:900px) { .stats-grid { grid-template-columns:repeat(2,1fr); } }
        @media(max-width:600px) {
          .payout-page { padding:14px; }
          .page-header { align-items:flex-start; flex-direction:column; }
          .stats-grid { gap:8px; }
          .stat-card { padding:12px; }
          .stat-card strong { font-size:16px; }
          .main-card,.detail-card { padding:13px; }
          .filters { flex-direction:column; }
          .detail-heading { align-items:flex-start; flex-direction:column; }
          .detail-grid { grid-template-columns:repeat(2,1fr); }
          .form-grid { grid-template-columns:1fr; }
          .form-group.full { grid-column:auto; }
          .modal { padding:17px; }
          .calculation-row { align-items:flex-start; flex-direction:column; }
          .calculation-row strong { text-align:left; }
        }
      `}</style>
    </main>
  );
}
