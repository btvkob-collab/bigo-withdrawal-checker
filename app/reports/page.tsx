'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import {
  ArrowLeft,
  RefreshCw,
  Download,
  Search,
  FileSpreadsheet,
  Wallet,
  CircleDollarSign,
  TrendingUp,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';

type Withdrawal = {
  id: string;
  bigo_id: string | null;
  withdrawal_at: string;
  amount: number | null;
  currency: string | null;
  status: string | null;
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

type Payout = {
  id: string;
  withdrawal_id: string;
  payout_date: string;
  payout_currency: string;
  payout_amount: number;
  amount_thb: number;
  reference_no: string | null;
};

type ReportRow = {
  withdrawal: Withdrawal;
  conversion: Conversion | null;
  payouts: Payout[];
  agreed: number;
  paid: number;
  remaining: number;
  status: 'Unpaid' | 'Partial' | 'Paid' | 'No conversion';
};

function localDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function vientianeDate(value: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Vientiane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

function number(value: number | null | undefined) {
  return Number(value || 0);
}

function money(value: number, currency = '') {
  return `${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}${currency ? ` ${currency}` : ''}`;
}

function dateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    timeZone: 'Asia/Vientiane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ReportsPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

  const [dateFrom, setDateFrom] = useState(localDate(firstDay));
  const [dateTo, setDateTo] = useState(localDate(today));

  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [conversions, setConversions] = useState<Conversion[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);

  const loadData = useCallback(async () => {
    setError('');

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        router.replace('/login');
        return;
      }

      const { data: admin, error: adminError } = await supabase
        .from('admin_profiles')
        .select('is_admin')
        .eq('id', authData.user.id)
        .maybeSingle();

      if (adminError) throw adminError;

      if (!admin?.is_admin) {
        router.replace('/');
        return;
      }

      const [withdrawalResult, conversionResult, payoutResult] =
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
            .select(
              'id,withdrawal_id,payout_date,payout_currency,payout_amount,amount_thb,reference_no'
            )
            .order('payout_date', { ascending: false }),
        ]);

      if (withdrawalResult.error) throw withdrawalResult.error;
      if (conversionResult.error) throw conversionResult.error;
      if (payoutResult.error) throw payoutResult.error;

      setWithdrawals((withdrawalResult.data || []) as Withdrawal[]);
      setConversions((conversionResult.data || []) as Conversion[]);
      setPayouts((payoutResult.data || []) as Payout[]);
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถโหลดรายงานได้');
    }
  }, [router, supabase]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      setLoading(true);
      await loadData();
      if (active) setLoading(false);
    }

    initialize();

    return () => {
      active = false;
    };
  }, [loadData]);

  const reportRows = useMemo<ReportRow[]>(() => {
    const conversionMap = new Map(
      conversions.map((item) => [item.withdrawal_id, item])
    );

    const payoutMap = new Map<string, Payout[]>();

    payouts.forEach((item) => {
      const current = payoutMap.get(item.withdrawal_id) || [];
      current.push(item);
      payoutMap.set(item.withdrawal_id, current);
    });

    return withdrawals
      .filter((item) => {
        const date = vientianeDate(item.withdrawal_at);
        return date >= dateFrom && date <= dateTo;
      })
      .map((withdrawal) => {
        const conversion = conversionMap.get(withdrawal.id) || null;
        const withdrawalPayouts = payoutMap.get(withdrawal.id) || [];

        const agreed = conversion
          ? number(conversion.agreed_amount_thb) ||
            number(conversion.amount_thb)
          : 0;

        const paid = withdrawalPayouts.reduce(
          (sum, item) => sum + number(item.amount_thb),
          0
        );

        const remaining = Math.max(agreed - paid, 0);

        let status: ReportRow['status'] = 'No conversion';

        if (conversion) {
          if (remaining <= 0) status = 'Paid';
          else if (paid > 0) status = 'Partial';
          else status = 'Unpaid';
        }

        return {
          withdrawal,
          conversion,
          payouts: withdrawalPayouts,
          agreed,
          paid,
          remaining,
          status,
        };
      })
      .filter((row) => {
        if (!search.trim()) return true;

        const keyword = search.trim().toLowerCase();

        return (
          (row.withdrawal.bigo_id || '').toLowerCase().includes(keyword) ||
          (row.withdrawal.agency_code || '').toLowerCase().includes(keyword) ||
          (row.withdrawal.bank_name || '').toLowerCase().includes(keyword)
        );
      });
  }, [withdrawals, conversions, payouts, dateFrom, dateTo, search]);

  const summary = useMemo(() => {
    const totalUsd = reportRows.reduce(
      (sum, row) => sum + number(row.withdrawal.amount),
      0
    );

    const totalConverted = reportRows.reduce(
      (sum, row) => sum + number(row.conversion?.amount_thb),
      0
    );

    const totalAgreed = reportRows.reduce((sum, row) => sum + row.agreed, 0);

    const totalPaid = reportRows.reduce((sum, row) => sum + row.paid, 0);

    const totalRemaining = reportRows.reduce(
      (sum, row) => sum + row.remaining,
      0
    );

    const totalPayoutThb = reportRows.reduce(
      (sum, row) =>
        sum +
        row.payouts
          .filter((payout) => payout.payout_currency === 'THB')
          .reduce((sub, payout) => sub + number(payout.payout_amount), 0),
      0
    );

    const totalPayoutLak = reportRows.reduce(
      (sum, row) =>
        sum +
        row.payouts
          .filter((payout) => payout.payout_currency === 'LAK')
          .reduce((sub, payout) => sub + number(payout.payout_amount), 0),
      0
    );

    return {
      totalUsd,
      totalConverted,
      totalAgreed,
      totalPaid,
      totalRemaining,
      totalPayoutThb,
      totalPayoutLak,
      unpaid: reportRows.filter((row) => row.status === 'Unpaid').length,
      partial: reportRows.filter((row) => row.status === 'Partial').length,
      paid: reportRows.filter((row) => row.status === 'Paid').length,
      noConversion: reportRows.filter((row) => row.status === 'No conversion')
        .length,
    };
  }, [reportRows]);

  async function handleRefresh() {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }

  function exportCsv() {
    const headers = [
      'BIGO ID',
      'Withdrawal Date',
      'USD',
      'USD THB Rate',
      'Converted THB',
      'Agreed THB',
      'Paid THB',
      'Remaining THB',
      'Payout THB',
      'Payout LAK',
      'Status',
      'Agency',
      'Bank',
    ];

    const rows = reportRows.map((row) => {
      const payoutThb = row.payouts
        .filter((item) => item.payout_currency === 'THB')
        .reduce((sum, item) => sum + number(item.payout_amount), 0);

      const payoutLak = row.payouts
        .filter((item) => item.payout_currency === 'LAK')
        .reduce((sum, item) => sum + number(item.payout_amount), 0);

      return [
        row.withdrawal.bigo_id || '',
        dateTime(row.withdrawal.withdrawal_at),
        number(row.withdrawal.amount),
        row.conversion?.usd_thb_rate ?? '',
        row.conversion?.amount_thb ?? '',
        row.agreed,
        row.paid,
        row.remaining,
        payoutThb,
        payoutLak,
        row.status,
        row.withdrawal.agency_code || '',
        row.withdrawal.bank_name || '',
      ];
    });

    const escapeCsv = (value: string | number) => {
      const text = String(value ?? '');
      return `"${text.replace(/"/g, '""')}"`;
    };

    const csv = [
      headers.map(escapeCsv).join(','),
      ...rows.map((row) => row.map(escapeCsv).join(',')),
    ].join('\r\n');

    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BIGO-Report-${dateFrom}-to-${dateTo}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function statusStyle(status: ReportRow['status']) {
    if (status === 'Paid') return 'status paid';
    if (status === 'Partial') return 'status partial';
    if (status === 'Unpaid') return 'status unpaid';
    return 'status missing';
  }

  return (
    <main className="page">
      <header className="topbar">
        <button className="back-button" onClick={() => router.push('/')}>
          <ArrowLeft size={18} />
          กลับหน้าหลัก
        </button>

        <div className="top-actions">
          <button
            className="secondary-button"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
            รีเฟรช
          </button>

          <button className="primary-button" onClick={exportCsv}>
            <Download size={16} />
            Export Excel (CSV)
          </button>
        </div>
      </header>

      <section className="heading">
        <div>
          <div className="eyebrow">BIGO WITHDRAWAL CHECKER</div>
          <h1>รายงานสรุปยอดถอนและการจ่าย</h1>
          <p>สรุปยอดถอน ยอดแปลง ยอดจ่าย และยอดคงเหลือ</p>
        </div>
        <FileSpreadsheet size={42} className="heading-icon" />
      </section>

      {error && <div className="error-box">{error}</div>}

      <section className="filter-panel">
        <div className="filter-title">
          <Search size={18} />
          ค้นหาและเลือกช่วงวันที่
        </div>

        <div className="filter-grid">
          <label>
            <span>วันที่เริ่มต้น</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </label>

          <label>
            <span>วันที่สิ้นสุด</span>
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </label>

          <label className="search-field">
            <span>ค้นหา BIGO ID / Agency / Bank</span>
            <div className="search-input">
              <Search size={17} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="พิมพ์คำค้นหา..."
              />
            </div>
          </label>
        </div>

        {dateFrom > dateTo && (
          <div className="inline-warning">
            วันที่เริ่มต้นต้องไม่อยู่หลังวันที่สิ้นสุด
          </div>
        )}
      </section>

      <section className="summary-grid">
        <div className="summary-card">
          <div className="summary-top">
            <span>ยอดถอนรวม</span>
            <CircleDollarSign size={21} />
          </div>
          <strong>{money(summary.totalUsd, 'USD')}</strong>
          <small>{reportRows.length.toLocaleString()} รายการ</small>
        </div>

        <div className="summary-card">
          <div className="summary-top">
            <span>ยอดแปลงเป็น THB</span>
            <TrendingUp size={21} />
          </div>
          <strong>{money(summary.totalConverted, 'THB')}</strong>
          <small>อ้างอิงเรตที่บันทึกไว้</small>
        </div>

        <div className="summary-card">
          <div className="summary-top">
            <span>ยอดตกลงจ่าย</span>
            <Wallet size={21} />
          </div>
          <strong>{money(summary.totalAgreed, 'THB')}</strong>
          <small>ยอดเป้าหมายการจ่าย</small>
        </div>

        <div className="summary-card">
          <div className="summary-top">
            <span>จ่ายแล้ว</span>
            <CheckCircle2 size={21} />
          </div>
          <strong className="green-text">
            {money(summary.totalPaid, 'THB')}
          </strong>
          <small>ยอดตัดจากยอดคงเหลือ</small>
        </div>

        <div className="summary-card">
          <div className="summary-top">
            <span>ยอดคงเหลือ</span>
            <Clock size={21} />
          </div>
          <strong className="orange-text">
            {money(summary.totalRemaining, 'THB')}
          </strong>
          <small>ยอดที่ยังต้องจ่าย</small>
        </div>
      </section>

      <section className="payout-summary">
        <div>
          <span>จ่ายเป็น THB จริง</span>
          <strong>{money(summary.totalPayoutThb, 'THB')}</strong>
        </div>
        <div>
          <span>จ่ายเป็น LAK จริง</span>
          <strong>{money(summary.totalPayoutLak, 'LAK')}</strong>
        </div>
      </section>

      <section className="status-panel">
        <div className="status-heading">
          <h2>สรุปสถานะการจ่าย</h2>
          <span>{reportRows.length} รายการ</span>
        </div>

        <div className="status-counts">
          <div>
            <span className="dot unpaid-dot" />
            <span>Unpaid</span>
            <strong>{summary.unpaid}</strong>
          </div>
          <div>
            <span className="dot partial-dot" />
            <span>Partial</span>
            <strong>{summary.partial}</strong>
          </div>
          <div>
            <span className="dot paid-dot" />
            <span>Paid</span>
            <strong>{summary.paid}</strong>
          </div>
          <div>
            <span className="dot missing-dot" />
            <span>No conversion</span>
            <strong>{summary.noConversion}</strong>
          </div>
        </div>
      </section>

      <section className="table-panel">
        <div className="table-heading">
          <div>
            <h2>รายละเอียดรายรายการ</h2>
            <p>แสดงเฉพาะรายการถอนที่มีสถานะ completed</p>
          </div>
          <span className="record-count">
            {reportRows.length.toLocaleString()} รายการ
          </span>
        </div>

        {loading ? (
          <div className="empty-state">
            <RefreshCw className="spin" size={24} />
            <p>กำลังโหลดรายงาน...</p>
          </div>
        ) : reportRows.length === 0 ? (
          <div className="empty-state">
            <AlertCircle size={28} />
            <p>ไม่พบข้อมูลในช่วงวันที่ที่เลือก</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>BIGO ID</th>
                  <th>วันที่ถอน</th>
                  <th className="right">USD</th>
                  <th className="right">เรต USD/THB</th>
                  <th className="right">ยอดแปลง THB</th>
                  <th className="right">ตกลงจ่าย THB</th>
                  <th className="right">จ่ายแล้ว THB</th>
                  <th className="right">คงเหลือ THB</th>
                  <th>สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {reportRows.map((row) => (
                  <tr key={row.withdrawal.id}>
                    <td>
                      <strong>{row.withdrawal.bigo_id || '-'}</strong>
                      <small>{row.withdrawal.agency_code || ''}</small>
                    </td>
                    <td>{dateTime(row.withdrawal.withdrawal_at)}</td>
                    <td className="right">
                      {money(number(row.withdrawal.amount))}
                    </td>
                    <td className="right">
                      {row.conversion
                        ? number(row.conversion.usd_thb_rate).toFixed(4)
                        : '-'}
                    </td>
                    <td className="right">
                      {row.conversion
                        ? money(number(row.conversion.amount_thb))
                        : '-'}
                    </td>
                    <td className="right">{money(row.agreed)}</td>
                    <td className="right green-text">{money(row.paid)}</td>
                    <td className="right orange-text">
                      {money(row.remaining)}
                    </td>
                    <td>
                      <span className={statusStyle(row.status)}>
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="footer-note">
        รายงานนี้ใช้ข้อมูลอัตราแลกเปลี่ยนและยอดจ่ายที่บันทึกไว้ในระบบ
        ไม่ได้คำนวณอัตราแลกเปลี่ยนย้อนหลังใหม่
      </footer>

      <style jsx>{`
        * {
          box-sizing: border-box;
        }

        .page {
          min-height: 100vh;
          background: #f5f7fb;
          color: #172033;
          padding: 24px;
          font-family: Arial, Helvetica, sans-serif;
        }

        .topbar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          margin-bottom: 30px;
        }

        button {
          cursor: pointer;
          font: inherit;
        }

        button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .back-button,
        .secondary-button,
        .primary-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border-radius: 9px;
          padding: 10px 14px;
          font-weight: 600;
        }

        .back-button,
        .secondary-button {
          background: #fff;
          border: 1px solid #dce2ec;
          color: #344054;
        }

        .primary-button {
          background: #2457d6;
          border: 1px solid #2457d6;
          color: white;
        }

        .top-actions {
          display: flex;
          gap: 9px;
        }

        .heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 24px;
        }

        .eyebrow {
          color: #64748b;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1.4px;
          margin-bottom: 8px;
        }

        h1 {
          font-size: 27px;
          margin: 0 0 7px;
          font-weight: 750;
        }

        .heading p,
        .table-heading p {
          color: #778196;
          margin: 0;
          font-size: 13px;
        }

        .heading-icon {
          color: #2457d6;
        }

        .filter-panel,
        .status-panel,
        .table-panel {
          background: #fff;
          border: 1px solid #e4e9f1;
          border-radius: 13px;
          padding: 19px;
          margin-bottom: 19px;
        }

        .filter-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 700;
          margin-bottom: 16px;
        }

        .filter-grid {
          display: grid;
          grid-template-columns: 1fr 1fr 2fr;
          gap: 14px;
        }

        label {
          display: flex;
          flex-direction: column;
          gap: 7px;
          font-size: 12px;
          font-weight: 650;
          color: #536078;
        }

        input {
          width: 100%;
          min-width: 0;
          height: 41px;
          border: 1px solid #dce2ec;
          border-radius: 8px;
          padding: 0 11px;
          outline: none;
          background: white;
          color: #172033;
        }

        input:focus {
          border-color: #4674df;
          box-shadow: 0 0 0 3px #4674df18;
        }

        .search-input {
          display: flex;
          align-items: center;
          gap: 8px;
          border: 1px solid #dce2ec;
          border-radius: 8px;
          padding-left: 10px;
        }

        .search-input input {
          border: 0;
          box-shadow: none;
        }

        .summary-grid {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 13px;
          margin-bottom: 15px;
        }

        .summary-card {
          background: #fff;
          border: 1px solid #e4e9f1;
          border-radius: 12px;
          padding: 16px;
          min-width: 0;
        }

        .summary-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          color: #69758a;
          font-size: 12px;
          gap: 5px;
          margin-bottom: 14px;
        }

        .summary-top svg {
          color: #5275c9;
          flex-shrink: 0;
        }

        .summary-card strong {
          display: block;
          font-size: 19px;
          line-height: 1.4;
          overflow-wrap: anywhere;
        }

        .summary-card small {
          display: block;
          color: #8993a5;
          margin-top: 7px;
          font-size: 11px;
        }

        .green-text {
          color: #13834d !important;
        }

        .orange-text {
          color: #c47a16 !important;
        }

        .payout-summary {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 13px;
          margin-bottom: 19px;
        }

        .payout-summary > div {
          background: #edf3ff;
          border: 1px solid #dce7ff;
          border-radius: 11px;
          padding: 15px 18px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        }

        .payout-summary span {
          color: #526586;
          font-size: 13px;
        }

        .payout-summary strong {
          color: #244fae;
          font-size: 17px;
        }

        .status-heading,
        .table-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 17px;
        }

        h2 {
          font-size: 16px;
          margin: 0;
        }

        .status-heading > span,
        .record-count {
          color: #7c879a;
          font-size: 12px;
        }

        .status-counts {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 12px;
        }

        .status-counts > div {
          background: #f8f9fc;
          border: 1px solid #edf0f5;
          border-radius: 9px;
          padding: 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 12px;
          color: #566176;
        }

        .status-counts strong {
          margin-left: auto;
          color: #202b40;
          font-size: 17px;
        }

        .dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          flex-shrink: 0;
        }

        .unpaid-dot {
          background: #d99a28;
        }

        .partial-dot {
          background: #3977d5;
        }

        .paid-dot {
          background: #1b9a60;
        }

        .missing-dot {
          background: #929baa;
        }

        .table-heading {
          margin-bottom: 18px;
        }

        .table-heading h2 {
          margin-bottom: 6px;
        }

        .table-scroll {
          overflow-x: auto;
          width: 100%;
        }

        table {
          width: 100%;
          min-width: 1120px;
          border-collapse: collapse;
          font-size: 12px;
        }

        th {
          background: #f7f9fc;
          color: #657188;
          text-align: left;
          padding: 12px 10px;
          white-space: nowrap;
          font-weight: 700;
          border-bottom: 1px solid #e6ebf2;
        }

        td {
          padding: 13px 10px;
          border-bottom: 1px solid #edf0f5;
          white-space: nowrap;
          color: #39465b;
        }

        td strong {
          display: block;
          color: #202b40;
        }

        td small {
          display: block;
          color: #8791a3;
          margin-top: 4px;
        }

        tbody tr:hover {
          background: #fafbfe;
        }

        .right {
          text-align: right;
          font-variant-numeric: tabular-nums;
        }

        .status {
          display: inline-flex;
          border-radius: 20px;
          padding: 5px 9px;
          font-size: 10px;
          font-weight: 750;
        }

        .paid {
          color: #087443;
          background: #e4f7ed;
        }

        .partial {
          color: #245bb7;
          background: #e9f1ff;
        }

        .unpaid {
          color: #a46608;
          background: #fff4dc;
        }

        .missing {
          color: #596579;
          background: #edf0f4;
        }

        .empty-state {
          min-height: 160px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #8993a5;
          gap: 9px;
          font-size: 13px;
        }

        .empty-state p {
          margin: 0;
        }

        .footer-note {
          color: #8490a3;
          text-align: center;
          font-size: 11px;
          padding: 8px 0 20px;
        }

        .error-box,
        .inline-warning {
          color: #a33b35;
          background: #fff0ef;
          border: 1px solid #ffd8d5;
          border-radius: 9px;
          padding: 12px 14px;
          margin-bottom: 16px;
          font-size: 13px;
        }

        .inline-warning {
          margin: 12px 0 0;
        }

        .spin {
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        @media (max-width: 1050px) {
          .summary-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media (max-width: 700px) {
          .page {
            padding: 14px;
          }

          .topbar {
            align-items: flex-start;
            flex-direction: column;
            margin-bottom: 23px;
          }

          .top-actions {
            width: 100%;
          }

          .top-actions button {
            flex: 1;
            padding: 10px 8px;
            font-size: 12px;
          }

          h1 {
            font-size: 22px;
          }

          .filter-grid {
            grid-template-columns: 1fr;
          }

          .summary-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 9px;
          }

          .summary-card {
            padding: 12px;
          }

          .summary-card strong {
            font-size: 16px;
          }

          .payout-summary {
            grid-template-columns: 1fr;
          }

          .status-counts {
            grid-template-columns: repeat(2, 1fr);
          }

          .status-counts > div {
            padding: 10px 8px;
            gap: 6px;
          }

          .heading-icon {
            width: 30px;
          }
        }
      `}</style>
    </main>
  );
}
