'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import {
  ArrowLeft,
  RefreshCw,
  Save,
  Pencil,
  History,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

type Withdrawal = {
  id: string;
  bigo_id: string;
  withdrawal_at: string;
  amount: number | null;
  currency: string | null;
  agency_code: string | null;
  status: string;
};

type DailyRate = {
  id: string;
  rate_date: string;
  usd_thb: number;
  thb_lak: number;
  note: string | null;
  updated_at: string;
};

type Conversion = {
  withdrawal_id: string;
  withdrawal_local_date: string | null;
  usd_amount: number;
  usd_thb_rate: number;
  amount_thb: number;
  exchange_rate_id: string | null;
  agreed_amount_thb: number | null;
  negotiation_note: string | null;
};

type RateHistory = {
  id: string;
  source_table: string;
  withdrawal_id: string | null;
  field_name: string;
  old_value: number | null;
  new_value: number | null;
  changed_at: string;
};

type ConversionForm = {
  usd_thb_rate: string;
  agreed_amount_thb: string;
  negotiation_note: string;
};

const supabase = createClient();

function vientianeDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Vientiane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value || '';

  return `${get('year')}-${get('month')}-${get('day')}`;
}

function todayVientiane() {
  return vientianeDate(new Date().toISOString());
}

function money(value: number | null | undefined, digits = 2) {
  if (value == null || !Number.isFinite(Number(value))) return '-';

  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function dateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  return date.toLocaleString('en-GB', {
    timeZone: 'Asia/Vientiane',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export default function RatesPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [userId, setUserId] = useState('');

  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [dailyRates, setDailyRates] = useState<DailyRate[]>([]);
  const [conversions, setConversions] = useState<Conversion[]>([]);
  const [history, setHistory] = useState<RateHistory[]>([]);

  const [rateDate, setRateDate] = useState(todayVientiane());
  const [usdThb, setUsdThb] = useState('');
  const [thbLak, setThbLak] = useState('');
  const [rateNote, setRateNote] = useState('');
  const [editingRateId, setEditingRateId] = useState<string | null>(null);

  const [selectedWithdrawal, setSelectedWithdrawal] =
    useState<Withdrawal | null>(null);

  const [conversionForm, setConversionForm] = useState<ConversionForm>({
    usd_thb_rate: '',
    agreed_amount_thb: '',
    negotiation_note: '',
  });

  async function loadData() {
    setLoading(true);
    setError('');

    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      router.replace('/login');
      setLoading(false);
      return;
    }

    setEmail(authData.user.email || '');
    setUserId(authData.user.id);

    const { data: profile, error: profileError } = await supabase
      .from('admin_profiles')
      .select('is_admin')
      .eq('id', authData.user.id)
      .single();

    if (profileError || !profile?.is_admin) {
      await supabase.auth.signOut();
      router.replace('/login');
      setLoading(false);
      return;
    }

    const [withdrawalResult, rateResult, conversionResult, historyResult] =
      await Promise.all([
        supabase
          .from('withdrawal_records')
          .select(
            'id, bigo_id, withdrawal_at, amount, currency, agency_code, status'
          )
          .order('withdrawal_at', { ascending: false })
          .limit(1000),

        supabase
          .from('exchange_rates')
          .select('*')
          .order('rate_date', { ascending: false })
          .limit(500),

        supabase
          .from('withdrawal_conversions')
          .select(
            'withdrawal_id, withdrawal_local_date, usd_amount, usd_thb_rate, amount_thb, exchange_rate_id, agreed_amount_thb, negotiation_note'
          ),

        supabase
          .from('exchange_rate_history')
          .select('*')
          .order('changed_at', { ascending: false })
          .limit(100),
      ]);

    if (withdrawalResult.error) {
      setError(`อ่านรายการถอนผิดพลาด: ${withdrawalResult.error.message}`);
      setLoading(false);
      return;
    }

    if (rateResult.error) {
      setError(`อ่านเรทประจำวันผิดพลาด: ${rateResult.error.message}`);
      setLoading(false);
      return;
    }

    if (conversionResult.error) {
      setError(`อ่าน Conversion ผิดพลาด: ${conversionResult.error.message}`);
      setLoading(false);
      return;
    }

    if (historyResult.error) {
      setError(`อ่านประวัติเรทผิดพลาด: ${historyResult.error.message}`);
      setLoading(false);
      return;
    }

    setWithdrawals((withdrawalResult.data || []) as Withdrawal[]);
    setDailyRates((rateResult.data || []) as DailyRate[]);
    setConversions((conversionResult.data || []) as Conversion[]);
    setHistory((historyResult.data || []) as RateHistory[]);

    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  function startEditRate(rate: DailyRate) {
    setEditingRateId(rate.id);
    setRateDate(rate.rate_date);
    setUsdThb(String(rate.usd_thb));
    setThbLak(String(rate.thb_lak));
    setRateNote(rate.note || '');
    setError('');
    setNotice('');
  }

  function resetRateForm() {
    setEditingRateId(null);
    setRateDate(todayVientiane());
    setUsdThb('');
    setThbLak('');
    setRateNote('');
  }

  async function saveDailyRate() {
    const usd = Number(usdThb);
    const lak = Number(thbLak);

    if (!rateDate) {
      setError('กรุณาเลือกวันที่ของเรท');
      return;
    }

    if (!Number.isFinite(usd) || usd <= 0) {
      setError('กรุณากรอกเรท USD/THB ให้ถูกต้อง');
      return;
    }

    if (!Number.isFinite(lak) || lak <= 0) {
      setError('กรุณากรอกเรท THB/LAK ให้ถูกต้อง');
      return;
    }

    if (!userId) {
      setError('ไม่พบข้อมูลผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');

    const payload = {
      rate_date: rateDate,
      usd_thb: usd,
      thb_lak: lak,
      note: rateNote.trim() || null,
      updated_at: new Date().toISOString(),
    };

    let result;

    if (editingRateId) {
      result = await supabase
        .from('exchange_rates')
        .update(payload)
        .eq('id', editingRateId);
    } else {
      result = await supabase.from('exchange_rates').upsert(
        {
          ...payload,
          created_by: userId,
        },
        { onConflict: 'rate_date' }
      );
    }

    setBusy(false);

    if (result.error) {
      setError(`บันทึกเรทไม่สำเร็จ: ${result.error.message}`);
      return;
    }

    resetRateForm();
    setNotice('บันทึกเรทประจำวันเรียบร้อยแล้ว');
    await loadData();
  }

  function startEditConversion(record: Withdrawal) {
    const existing = conversions.find(
      (item) => item.withdrawal_id === record.id
    );

    const date = vientianeDate(record.withdrawal_at);
    const dailyRate = dailyRates.find((item) => item.rate_date === date);

    setSelectedWithdrawal(record);

    setConversionForm({
      usd_thb_rate: String(existing?.usd_thb_rate ?? dailyRate?.usd_thb ?? ''),
      agreed_amount_thb:
        existing?.agreed_amount_thb == null
          ? ''
          : String(existing.agreed_amount_thb),
      negotiation_note: existing?.negotiation_note || '',
    });

    setError('');
    setNotice('');
  }

  async function saveConversion() {
    if (!selectedWithdrawal) return;

    if (!userId) {
      setError('ไม่พบข้อมูลผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่');
      return;
    }

    const localDate = vientianeDate(selectedWithdrawal.withdrawal_at);

    if (!localDate) {
      setError('ไม่สามารถอ่านวันที่ถอนของรายการนี้ได้');
      return;
    }

    // ต้องมีเรทประจำวันที่ตรงกับวันที่ถอนเท่านั้น
    const dailyRate = dailyRates.find((item) => item.rate_date === localDate);

    if (!dailyRate?.id) {
      setError(`ไม่พบเรทประจำวันของวันที่ ${localDate} กรุณาบันทึกเรทก่อน`);
      return;
    }

    const usdRate = Number(conversionForm.usd_thb_rate);
    const usdAmount = Number(selectedWithdrawal.amount || 0);

    if (!Number.isFinite(usdRate) || usdRate <= 0) {
      setError('กรุณากรอกเรท USD/THB ให้ถูกต้อง');
      return;
    }

    if (!Number.isFinite(usdAmount) || usdAmount <= 0) {
      setError('ยอดถอน USD ไม่ถูกต้อง');
      return;
    }

    const agreedText = conversionForm.agreed_amount_thb.trim();

    const agreedAmount = agreedText === '' ? null : Number(agreedText);

    if (
      agreedAmount !== null &&
      (!Number.isFinite(agreedAmount) || agreedAmount < 0)
    ) {
      setError('ยอด THB หลังต่อรองต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      return;
    }

    const calculated = Number((usdAmount * usdRate).toFixed(2));

    setBusy(true);
    setError('');
    setNotice('');

    const payload = {
      withdrawal_id: selectedWithdrawal.id,
      withdrawal_local_date: localDate,
      usd_amount: usdAmount,
      usd_thb_rate: usdRate,
      amount_thb: calculated,
      exchange_rate_id: dailyRate.id,
      agreed_amount_thb: agreedAmount,
      negotiation_note: conversionForm.negotiation_note.trim() || null,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };

    const { error: saveError } = await supabase
      .from('withdrawal_conversions')
      .upsert(payload, { onConflict: 'withdrawal_id' });

    setBusy(false);

    if (saveError) {
      setError(`บันทึก Conversion ไม่สำเร็จ: ${saveError.message}`);
      return;
    }

    const savedBigoId = selectedWithdrawal.bigo_id;

    setSelectedWithdrawal(null);
    setNotice(`บันทึก Conversion ของ BIGO ID ${savedBigoId} เรียบร้อยแล้ว`);

    await loadData();
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  const conversionById = new Map(
    conversions.map((item) => [item.withdrawal_id, item])
  );

  const dailyRateByDate = new Map(
    dailyRates.map((item) => [item.rate_date, item])
  );

  if (loading) {
    return <main className="page loading">Loading rate management...</main>;
  }

  return (
    <main className="page">
      <header className="topbar">
        <div>
          <h1>BIGO Rate & Payment Management</h1>
          <p>{email}</p>
        </div>

        <div className="top-actions">
          <button onClick={loadData} disabled={busy}>
            <RefreshCw size={16} /> Refresh
          </button>

          <button onClick={handleLogout} disabled={busy}>
            Logout
          </button>
        </div>
      </header>

      <nav className="navigation">
        <button onClick={() => router.push('/')}>
          <ArrowLeft size={16} /> Back to Dashboard
        </button>
      </nav>

      {error && (
        <div className="message error">
          <AlertCircle size={18} /> {error}
        </div>
      )}

      {notice && (
        <div className="message success">
          <CheckCircle2 size={18} /> {notice}
        </div>
      )}

      <section className="panel">
        <h2>1. Daily Exchange Rates</h2>

        <p className="muted">
          กำหนดเรทมาตรฐานรายวัน โดยใช้วันที่ลาว (Asia/Vientiane)
        </p>

        <div className="form-grid">
          <label>
            Rate Date
            <input
              type="date"
              value={rateDate}
              onChange={(e) => setRateDate(e.target.value)}
            />
          </label>

          <label>
            USD / THB
            <input
              type="number"
              min="0"
              step="0.000001"
              value={usdThb}
              onChange={(e) => setUsdThb(e.target.value)}
              placeholder="เช่น 33.00"
            />
          </label>

          <label>
            THB / LAK
            <input
              type="number"
              min="0"
              step="0.000001"
              value={thbLak}
              onChange={(e) => setThbLak(e.target.value)}
              placeholder="เช่น 686"
            />
          </label>

          <label>
            Note
            <input
              value={rateNote}
              onChange={(e) => setRateNote(e.target.value)}
              placeholder="หมายเหตุ"
            />
          </label>
        </div>

        <div className="actions">
          <button className="primary" onClick={saveDailyRate} disabled={busy}>
            <Save size={16} />
            {busy
              ? 'Saving...'
              : editingRateId
              ? 'Update Rate'
              : 'Save Daily Rate'}
          </button>

          {editingRateId && (
            <button onClick={resetRateForm} disabled={busy}>
              Cancel Edit
            </button>
          )}
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>USD / THB</th>
                <th>THB / LAK</th>
                <th>Note</th>
                <th>Updated</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {dailyRates.map((rate) => (
                <tr key={rate.id}>
                  <td>{rate.rate_date}</td>
                  <td>{rate.usd_thb}</td>
                  <td>{rate.thb_lak}</td>
                  <td>{rate.note || '-'}</td>
                  <td>{rate.updated_at ? dateTime(rate.updated_at) : '-'}</td>
                  <td>
                    <button onClick={() => startEditRate(rate)}>
                      <Pencil size={15} /> Edit
                    </button>
                  </td>
                </tr>
              ))}

              {dailyRates.length === 0 && (
                <tr>
                  <td colSpan={6}>ยังไม่มีเรทประจำวัน</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>2. Individual Withdrawal Rates</h2>

        <p className="muted">
          ใช้เรทประจำวันที่ตรงกับวันที่ถอนเป็นค่าเริ่มต้น และบันทึก Snapshot
          ของเรทไว้ในแต่ละรายการ
        </p>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>BIGO ID</th>
                <th>Withdrawal Date</th>
                <th>Agency</th>
                <th>Original USD</th>
                <th>USD / THB</th>
                <th>Calculated THB</th>
                <th>Agreed THB</th>
                <th>THB / LAK</th>
                <th>Conversion</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {withdrawals.map((record) => {
                const date = vientianeDate(record.withdrawal_at);

                const conversion = conversionById.get(record.id);

                const daily = dailyRateByDate.get(date);

                const usdRate = conversion?.usd_thb_rate ?? daily?.usd_thb;

                const lakRate = daily?.thb_lak;

                const calculated =
                  conversion?.amount_thb ??
                  (usdRate != null
                    ? Number(record.amount || 0) * Number(usdRate)
                    : null);

                return (
                  <tr key={record.id}>
                    <td>{record.bigo_id}</td>
                    <td>{date}</td>
                    <td>{record.agency_code || '-'}</td>
                    <td>USD {money(record.amount)}</td>
                    <td>{usdRate ?? 'Not set'}</td>
                    <td>
                      {calculated == null
                        ? 'Missing rate'
                        : `THB ${money(calculated)}`}
                    </td>
                    <td>
                      {conversion?.agreed_amount_thb == null
                        ? '-'
                        : `THB ${money(conversion.agreed_amount_thb)}`}
                    </td>
                    <td>{lakRate ?? 'Not set'}</td>
                    <td>
                      {conversion ? (
                        <span className="status-done">Saved</span>
                      ) : (
                        <span className="status-pending">Not saved</span>
                      )}
                    </td>
                    <td>
                      <button
                        onClick={() => startEditConversion(record)}
                        disabled={busy}
                      >
                        <Pencil size={15} />
                        {conversion ? 'Edit' : 'Convert'}
                      </button>
                    </td>
                  </tr>
                );
              })}

              {withdrawals.length === 0 && (
                <tr>
                  <td colSpan={10}>ยังไม่มีรายการถอน BIGO</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="small-note">
          THB/LAK ในตารางนี้เป็นเรทอ้างอิงของวันถอนเท่านั้น
          การจ่ายเงินจริงจะใช้เรท THB/LAK ของวันที่จ่ายในหน้า Payout
        </p>

        <p className="small-note">
          แสดงรายการถอนล่าสุดไม่เกิน 1,000 รายการในหน้านี้
        </p>
      </section>

      <section className="panel">
        <h2>
          <History size={19} /> 3. Rate Change History
        </h2>

        <p className="muted">ประวัติการแก้ไขเรทที่บันทึกผ่านฐานข้อมูล</p>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date / Time</th>
                <th>Source</th>
                <th>BIGO Record</th>
                <th>Field</th>
                <th>Old Value</th>
                <th>New Value</th>
              </tr>
            </thead>

            <tbody>
              {history.map((item) => (
                <tr key={item.id}>
                  <td>{dateTime(item.changed_at)}</td>
                  <td>{item.source_table}</td>
                  <td>{item.withdrawal_id || '-'}</td>
                  <td>{item.field_name}</td>
                  <td>{item.old_value ?? '-'}</td>
                  <td>{item.new_value ?? '-'}</td>
                </tr>
              ))}

              {history.length === 0 && (
                <tr>
                  <td colSpan={6}>ยังไม่มีประวัติการแก้ไขเรท</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedWithdrawal && (
        <div className="overlay">
          <div className="modal">
            <h2>Edit Rate - BIGO ID {selectedWithdrawal.bigo_id}</h2>

            <p className="muted">
              Original amount: USD {money(selectedWithdrawal.amount)}
            </p>

            <p className="muted">
              Withdrawal date: {vientianeDate(selectedWithdrawal.withdrawal_at)}
            </p>

            {(() => {
              const date = vientianeDate(selectedWithdrawal.withdrawal_at);

              const daily = dailyRateByDate.get(date);

              return daily ? (
                <div className="rate-reference">
                  <strong>Daily rate reference</strong>
                  <div>Date: {daily.rate_date}</div>
                  <div>USD / THB: {daily.usd_thb}</div>
                  <div>THB / LAK: {daily.thb_lak}</div>
                  <p>
                    ระบบจะบันทึก ID ของเรทประจำวันที่ตรงกับ วันที่ถอนนี้เป็น
                    Snapshot
                  </p>
                </div>
              ) : (
                <div className="message error">
                  <AlertCircle size={18} />
                  ไม่พบเรทประจำวันของ {date}
                  กรุณาปิดหน้าต่างนี้และบันทึกเรทก่อน
                </div>
              );
            })()}

            <div className="modal-grid">
              <label>
                USD / THB Rate
                <input
                  type="number"
                  min="0"
                  step="0.000001"
                  value={conversionForm.usd_thb_rate}
                  onChange={(e) =>
                    setConversionForm({
                      ...conversionForm,
                      usd_thb_rate: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Agreed Amount (THB)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={conversionForm.agreed_amount_thb}
                  onChange={(e) =>
                    setConversionForm({
                      ...conversionForm,
                      agreed_amount_thb: e.target.value,
                    })
                  }
                  placeholder="เว้นว่างถ้าใช้ยอดคำนวณมาตรฐาน"
                />
              </label>

              <label>
                Negotiation Note
                <textarea
                  value={conversionForm.negotiation_note}
                  onChange={(e) =>
                    setConversionForm({
                      ...conversionForm,
                      negotiation_note: e.target.value,
                    })
                  }
                  placeholder="เหตุผลหรือรายละเอียดการต่อรอง"
                />
              </label>
            </div>

            <div className="preview">
              <div>
                Calculated THB:
                <strong>
                  THB{' '}
                  {money(
                    Number(selectedWithdrawal.amount || 0) *
                      Number(conversionForm.usd_thb_rate || 0)
                  )}
                </strong>
              </div>

              <div>
                Estimated LAK:
                <strong>
                  LAK{' '}
                  {money(
                    Number(
                      conversionForm.agreed_amount_thb.trim() === ''
                        ? Number(selectedWithdrawal.amount || 0) *
                            Number(conversionForm.usd_thb_rate || 0)
                        : conversionForm.agreed_amount_thb
                    ) *
                      Number(
                        dailyRateByDate.get(
                          vientianeDate(selectedWithdrawal.withdrawal_at)
                        )?.thb_lak || 0
                      ),
                    0
                  )}
                </strong>
              </div>
            </div>

            <p className="small-note">
              ยอด LAK ด้านบนเป็นเพียงตัวอย่างจากเรทวันถอน
              ยอดจ่ายจริงจะคำนวณด้วยเรท THB/LAK ของวันที่จ่าย ในหน้า Payout
            </p>

            <div className="actions">
              <button
                onClick={() => setSelectedWithdrawal(null)}
                disabled={busy}
              >
                Cancel
              </button>

              <button
                className="primary"
                onClick={saveConversion}
                disabled={
                  busy ||
                  !dailyRateByDate.get(
                    vientianeDate(selectedWithdrawal.withdrawal_at)
                  )
                }
              >
                <Save size={16} />
                {busy ? 'Saving...' : 'Save This Record'}
              </button>
            </div>
          </div>
        </div>
      )}

      <footer>
        BIGO Withdrawal Checker · Rate Management · Asia/Vientiane
      </footer>

      <style jsx>{`
        .page {
          min-height: 100vh;
          padding: 24px;
          background: #f5f7fb;
          color: #172033;
          font-family: Arial, sans-serif;
        }

        .topbar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
          flex-wrap: wrap;
          margin-bottom: 18px;
        }

        h1 {
          margin: 0;
          font-size: 25px;
        }

        h2 {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0 0 8px;
          font-size: 19px;
        }

        p {
          margin: 7px 0;
        }

        .muted,
        .small-note {
          color: #64748b;
          font-size: 13px;
        }

        .top-actions,
        .navigation,
        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          align-items: center;
        }

        button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          padding: 9px 13px;
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          background: white;
          color: #172033;
          font: inherit;
          cursor: pointer;
        }

        button:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        button.primary {
          background: #1d4ed8;
          border-color: #1d4ed8;
          color: white;
        }

        .navigation {
          margin-bottom: 18px;
        }

        .panel {
          margin: 18px 0;
          padding: 19px;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          background: white;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
        }

        .form-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 13px;
          margin: 17px 0;
        }

        label {
          display: flex;
          flex-direction: column;
          gap: 6px;
          min-width: 0;
          color: #334155;
          font-size: 13px;
          font-weight: 600;
        }

        input,
        textarea {
          width: 100%;
          box-sizing: border-box;
          padding: 10px;
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          background: white;
          color: #172033;
          font: inherit;
        }

        textarea {
          min-height: 85px;
          resize: vertical;
        }

        .actions {
          margin: 13px 0;
        }

        .table-wrap {
          width: 100%;
          overflow-x: auto;
          margin-top: 16px;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          white-space: nowrap;
          font-size: 13px;
        }

        th,
        td {
          padding: 11px 12px;
          border-bottom: 1px solid #e2e8f0;
          text-align: left;
        }

        th {
          background: #f8fafc;
          color: #334155;
        }

        .message {
          display: flex;
          align-items: center;
          gap: 9px;
          margin: 12px 0;
          padding: 12px;
          border-radius: 8px;
        }

        .error {
          background: #fee2e2;
          color: #991b1b;
        }

        .success {
          background: #dcfce7;
          color: #166534;
        }

        .status-done {
          color: #166534;
          font-weight: 700;
        }

        .status-pending {
          color: #b45309;
          font-weight: 700;
        }

        .rate-reference {
          margin: 14px 0;
          padding: 13px;
          border: 1px solid #bfdbfe;
          border-radius: 8px;
          background: #eff6ff;
          color: #1e3a8a;
          font-size: 13px;
          line-height: 1.7;
        }

        .overlay {
          position: fixed;
          inset: 0;
          z-index: 100;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          overflow-y: auto;
          background: rgba(15, 23, 42, 0.55);
        }

        .modal {
          width: 100%;
          max-width: 600px;
          max-height: 90vh;
          overflow-y: auto;
          padding: 22px;
          border-radius: 13px;
          background: white;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
        }

        .modal h2 {
          margin-bottom: 8px;
        }

        .modal-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
          margin: 18px 0;
        }

        .modal-grid label:last-child {
          grid-column: 1 / -1;
        }

        .preview {
          display: grid;
          gap: 10px;
          margin: 15px 0;
          padding: 13px;
          border-radius: 8px;
          background: #f1f5f9;
        }

        .preview div {
          display: flex;
          justify-content: space-between;
          gap: 12px;
        }

        footer {
          padding: 20px 0;
          text-align: center;
          color: #64748b;
          font-size: 12px;
        }

        .loading {
          padding: 40px;
        }

        @media (max-width: 850px) {
          .form-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 560px) {
          .page {
            padding: 13px;
          }

          .form-grid,
          .modal-grid {
            grid-template-columns: 1fr;
          }

          .modal-grid label:last-child {
            grid-column: auto;
          }

          h1 {
            font-size: 21px;
          }
        }
      `}</style>
    </main>
  );
}
