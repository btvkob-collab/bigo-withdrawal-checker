'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import {
  ArrowLeft,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  Wallet,
  Landmark,
  Save,
  X,
  AlertCircle,
  CheckCircle2,
  Power,
} from 'lucide-react';

type PayoutAccount = {
  id: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  account_currency: string;
  is_active: boolean;
  note: string | null;
  created_by: string | null;
  created_at: string;
  account_type: string | null;
  bigo_id: string | null;
  label: string | null;
};

type AccountForm = {
  account_type: string;
  label: string;
  bigo_id: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  account_currency: string;
  note: string;
  is_active: boolean;
};

const emptyForm: AccountForm = {
  account_type: 'source',
  label: '',
  bigo_id: '',
  bank_name: '',
  account_name: '',
  account_number: '',
  account_currency: 'THB',
  note: '',
  is_active: true,
};

export default function PayoutAccountsPage() {
  const router = useRouter();
  const supabase = createClient();

  const [accounts, setAccounts] = useState<PayoutAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AccountForm>(emptyForm);

  const [filterType, setFilterType] = useState('all');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    checkAdmin();
  }, []);

  async function checkAdmin() {
    setLoading(true);
    setError('');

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
      setIsAdmin(false);
      setLoading(false);
      router.replace('/');
      return;
    }

    setIsAdmin(true);
    await loadAccounts();
  }

  async function loadAccounts() {
    setError('');

    const { data, error: queryError } = await supabase
      .from('payout_accounts')
      .select('*')
      .order('created_at', { ascending: false });

    if (queryError) {
      setError('ไม่สามารถโหลดบัญชีได้: ' + queryError.message);
      setLoading(false);
      return;
    }

    setAccounts((data || []) as PayoutAccount[]);
    setLoading(false);
  }

  function openNewForm(type: string = 'source') {
    setEditingId(null);
    setForm({
      ...emptyForm,
      account_type: type,
    });
    setMessage('');
    setError('');
    setShowForm(true);
  }

  function openEditForm(account: PayoutAccount) {
    setEditingId(account.id);
    setForm({
      account_type: account.account_type || 'source',
      label: account.label || '',
      bigo_id: account.bigo_id || '',
      bank_name: account.bank_name,
      account_name: account.account_name,
      account_number: account.account_number,
      account_currency: account.account_currency,
      note: account.note || '',
      is_active: account.is_active,
    });
    setMessage('');
    setError('');
    setShowForm(true);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!form.bank_name.trim()) {
      setError('กรุณากรอกชื่อธนาคาร');
      return;
    }

    if (!form.account_name.trim()) {
      setError('กรุณากรอกชื่อเจ้าของบัญชี');
      return;
    }

    if (!form.account_number.trim()) {
      setError('กรุณากรอกเลขบัญชี');
      return;
    }

    if (!form.account_currency.trim()) {
      setError('กรุณาเลือกสกุลเงิน');
      return;
    }

    if (!form.account_type) {
      setError('กรุณาเลือกประเภทบัญชี');
      return;
    }

    setSaving(true);
    setError('');
    setMessage('');

    const payload = {
      account_type: form.account_type,
      label: form.label.trim() || null,
      bigo_id:
        form.account_type === 'recipient' ? form.bigo_id.trim() || null : null,
      bank_name: form.bank_name.trim(),
      account_name: form.account_name.trim(),
      account_number: form.account_number.trim(),
      account_currency: form.account_currency,
      note: form.note.trim() || null,
      is_active: form.is_active,
    };

    let result;

    if (editingId) {
      result = await supabase
        .from('payout_accounts')
        .update(payload)
        .eq('id', editingId);
    } else {
      result = await supabase.from('payout_accounts').insert({
        ...payload,
        created_by: userId,
      });
    }

    if (result.error) {
      setError('บันทึกไม่สำเร็จ: ' + result.error.message);
      setSaving(false);
      return;
    }

    setMessage(editingId ? 'แก้ไขบัญชีสำเร็จ' : 'เพิ่มบัญชีสำเร็จ');
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);

    await loadAccounts();
    setSaving(false);
  }

  async function toggleActive(account: PayoutAccount) {
    const { error: updateError } = await supabase
      .from('payout_accounts')
      .update({ is_active: !account.is_active })
      .eq('id', account.id);

    if (updateError) {
      setError('เปลี่ยนสถานะไม่สำเร็จ: ' + updateError.message);
      return;
    }

    setMessage(
      !account.is_active ? 'เปิดใช้งานบัญชีแล้ว' : 'ปิดใช้งานบัญชีแล้ว'
    );

    await loadAccounts();
  }

  async function deleteAccount(account: PayoutAccount) {
    const confirmed = window.confirm(
      `ต้องการลบบัญชี ${account.bank_name} - ${account.account_name} ใช่หรือไม่?`
    );

    if (!confirmed) return;

    const { error: deleteError } = await supabase
      .from('payout_accounts')
      .delete()
      .eq('id', account.id);

    if (deleteError) {
      setError(
        'ลบบัญชีไม่สำเร็จ บัญชีนี้อาจถูกใช้อ้างอิงในรายการจ่ายเงินแล้ว: ' +
          deleteError.message
      );
      return;
    }

    setMessage('ลบบัญชีเรียบร้อยแล้ว');
    await loadAccounts();
  }

  const filteredAccounts = accounts.filter((account) => {
    if (filterType === 'all') return true;
    return account.account_type === filterType;
  });

  const sourceCount = accounts.filter(
    (account) => account.account_type === 'source'
  ).length;

  const recipientCount = accounts.filter(
    (account) => account.account_type === 'recipient'
  ).length;

  const activeCount = accounts.filter((account) => account.is_active).length;

  if (loading) {
    return (
      <div className="loading-page">
        <RefreshCw className="spin" size={24} />
        <p>กำลังโหลดข้อมูล...</p>
      </div>
    );
  }

  if (!isAdmin) return null;

  return (
    <main className="accounts-page">
      <header className="page-header">
        <div className="header-left">
          <button className="back-button" onClick={() => router.push('/')}>
            <ArrowLeft size={18} />
            Dashboard
          </button>

          <div className="title-area">
            <div className="title-icon">
              <Wallet size={25} />
            </div>
            <div>
              <h1>จัดการบัญชีรับ–จ่ายเงิน</h1>
              <p>Payout Accounts Management</p>
            </div>
          </div>
        </div>

        <button className="primary-button" onClick={() => openNewForm()}>
          <Plus size={18} />
          เพิ่มบัญชีใหม่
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
          <div className="stat-icon purple">
            <Landmark size={22} />
          </div>
          <div>
            <p>บัญชีทั้งหมด</p>
            <strong>{accounts.length}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon blue">
            <Wallet size={22} />
          </div>
          <div>
            <p>บัญชีต้นทาง</p>
            <strong>{sourceCount}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon orange">
            <Landmark size={22} />
          </div>
          <div>
            <p>บัญชีปลายทาง</p>
            <strong>{recipientCount}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <p>บัญชีใช้งานอยู่</p>
            <strong>{activeCount}</strong>
          </div>
        </div>
      </section>

      <section className="content-card">
        <div className="section-heading">
          <div>
            <h2>รายการบัญชีธนาคาร</h2>
            <p>จัดการบัญชีต้นทางและบัญชีผู้รับเงิน</p>
          </div>

          <button className="refresh-button" onClick={loadAccounts}>
            <RefreshCw size={16} />
            รีเฟรช
          </button>
        </div>

        <div className="filter-row">
          <button
            className={filterType === 'all' ? 'filter active' : 'filter'}
            onClick={() => setFilterType('all')}
          >
            ทั้งหมด
          </button>

          <button
            className={filterType === 'source' ? 'filter active' : 'filter'}
            onClick={() => setFilterType('source')}
          >
            บัญชีต้นทาง
          </button>

          <button
            className={filterType === 'recipient' ? 'filter active' : 'filter'}
            onClick={() => setFilterType('recipient')}
          >
            บัญชีปลายทาง
          </button>
        </div>

        {filteredAccounts.length === 0 ? (
          <div className="empty-state">
            <Wallet size={42} />
            <h3>ยังไม่มีบัญชีธนาคาร</h3>
            <p>กดปุ่มเพิ่มบัญชีใหม่เพื่อเริ่มต้น</p>
            <button className="primary-button" onClick={() => openNewForm()}>
              <Plus size={17} />
              เพิ่มบัญชีแรก
            </button>
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>ประเภท</th>
                  <th>ชื่อบัญชี / BIGO ID</th>
                  <th>ธนาคาร</th>
                  <th>เลขบัญชี</th>
                  <th>สกุลเงิน</th>
                  <th>สถานะ</th>
                  <th>จัดการ</th>
                </tr>
              </thead>

              <tbody>
                {filteredAccounts.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <span
                        className={
                          account.account_type === 'recipient'
                            ? 'type-badge recipient'
                            : 'type-badge source'
                        }
                      >
                        {account.account_type === 'recipient'
                          ? 'ปลายทาง'
                          : account.account_type === 'source'
                          ? 'ต้นทาง'
                          : 'ยังไม่กำหนด'}
                      </span>
                    </td>

                    <td>
                      <strong>{account.label || account.account_name}</strong>
                      <small>{account.account_name}</small>
                      {account.bigo_id && (
                        <small className="bigo-id">
                          BIGO: {account.bigo_id}
                        </small>
                      )}
                    </td>

                    <td>{account.bank_name}</td>
                    <td className="account-number">{account.account_number}</td>
                    <td>
                      <span className="currency-badge">
                        {account.account_currency}
                      </span>
                    </td>

                    <td>
                      <span
                        className={
                          account.is_active
                            ? 'status-badge active'
                            : 'status-badge inactive'
                        }
                      >
                        {account.is_active ? 'ใช้งาน' : 'ปิดใช้งาน'}
                      </span>
                    </td>

                    <td>
                      <div className="action-buttons">
                        <button
                          className="icon-button edit"
                          title="แก้ไข"
                          onClick={() => openEditForm(account)}
                        >
                          <Pencil size={16} />
                        </button>

                        <button
                          className="icon-button toggle"
                          title={account.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          onClick={() => toggleActive(account)}
                        >
                          <Power size={16} />
                        </button>

                        <button
                          className="icon-button delete"
                          title="ลบ"
                          onClick={() => deleteAccount(account)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showForm && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <div>
                <h2>{editingId ? 'แก้ไขบัญชีธนาคาร' : 'เพิ่มบัญชีธนาคาร'}</h2>
                <p>กรอกข้อมูลบัญชีสำหรับระบบจ่ายเงิน</p>
              </div>

              <button
                className="close-button"
                onClick={() => setShowForm(false)}
              >
                <X size={21} />
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="form-grid">
                <div className="form-group full">
                  <label>ประเภทบัญชี *</label>
                  <select
                    value={form.account_type}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        account_type: e.target.value,
                        bigo_id:
                          e.target.value === 'source' ? '' : form.bigo_id,
                      })
                    }
                  >
                    <option value="source">
                      Source - บัญชีต้นทางสำหรับจ่ายเงิน
                    </option>
                    <option value="recipient">
                      Recipient - บัญชีปลายทางผู้รับเงิน
                    </option>
                  </select>
                </div>

                <div className="form-group full">
                  <label>ชื่อเรียกบัญชี</label>
                  <input
                    value={form.label}
                    onChange={(e) =>
                      setForm({ ...form, label: e.target.value })
                    }
                    placeholder="เช่น บัญชีจ่ายเงินหลัก"
                  />
                </div>

                {form.account_type === 'recipient' && (
                  <div className="form-group full">
                    <label>BIGO ID</label>
                    <input
                      value={form.bigo_id}
                      onChange={(e) =>
                        setForm({ ...form, bigo_id: e.target.value })
                      }
                      placeholder="กรอก BIGO ID ของผู้รับเงิน"
                    />
                  </div>
                )}

                <div className="form-group">
                  <label>ธนาคาร *</label>
                  <input
                    required
                    value={form.bank_name}
                    onChange={(e) =>
                      setForm({ ...form, bank_name: e.target.value })
                    }
                    placeholder="เช่น BCEL"
                  />
                </div>

                <div className="form-group">
                  <label>สกุลเงินบัญชี *</label>
                  <select
                    value={form.account_currency}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        account_currency: e.target.value,
                      })
                    }
                  >
                    <option value="THB">THB</option>
                    <option value="LAK">LAK</option>
                    <option value="USD">USD</option>
                  </select>
                </div>

                <div className="form-group full">
                  <label>ชื่อเจ้าของบัญชี *</label>
                  <input
                    required
                    value={form.account_name}
                    onChange={(e) =>
                      setForm({ ...form, account_name: e.target.value })
                    }
                    placeholder="ชื่อเจ้าของบัญชีตามธนาคาร"
                  />
                </div>

                <div className="form-group full">
                  <label>เลขบัญชี *</label>
                  <input
                    required
                    value={form.account_number}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        account_number: e.target.value,
                      })
                    }
                    placeholder="กรอกเลขบัญชี"
                  />
                </div>

                <div className="form-group full">
                  <label>หมายเหตุ</label>
                  <textarea
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                    rows={3}
                    placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)"
                  />
                </div>

                <div className="form-group full checkbox-group">
                  <label>
                    <input
                      type="checkbox"
                      checked={form.is_active}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          is_active: e.target.checked,
                        })
                      }
                    />
                    เปิดใช้งานบัญชีนี้
                  </label>
                </div>
              </div>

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
                  disabled={saving}
                >
                  {saving ? (
                    <RefreshCw size={17} className="spin" />
                  ) : (
                    <Save size={17} />
                  )}
                  {saving ? 'กำลังบันทึก...' : 'บันทึกบัญชี'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx>{`
        .accounts-page {
          max-width: 1450px;
          margin: auto;
          padding: 28px;
          color: #172033;
        }
        .page-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          margin-bottom: 25px;
        }
        .header-left {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }
        .back-button,
        .refresh-button {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          border: 1px solid #dce2eb;
          background: white;
          color: #344054;
          border-radius: 9px;
          padding: 9px 13px;
          cursor: pointer;
          font-weight: 600;
          width: fit-content;
        }
        .title-area {
          display: flex;
          align-items: center;
          gap: 13px;
        }
        .title-icon {
          background: #e9eaff;
          color: #5145cd;
          width: 48px;
          height: 48px;
          border-radius: 13px;
          display: grid;
          place-items: center;
        }
        h1 {
          font-size: 25px;
          margin: 0;
          font-weight: 750;
        }
        .title-area p {
          color: #7a8496;
          margin: 4px 0 0;
          font-size: 13px;
        }
        .primary-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border: 0;
          border-radius: 9px;
          background: #5145cd;
          color: white;
          padding: 11px 17px;
          cursor: pointer;
          font-weight: 650;
        }
        .primary-button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 15px;
          margin-bottom: 22px;
        }
        .stat-card {
          display: flex;
          align-items: center;
          gap: 13px;
          background: white;
          padding: 18px;
          border-radius: 13px;
          border: 1px solid #e8ebf1;
        }
        .stat-icon {
          width: 43px;
          height: 43px;
          border-radius: 11px;
          display: grid;
          place-items: center;
        }
        .purple { background: #eeeaff; color: #6554c0; }
        .blue { background: #e8f2ff; color: #2876c7; }
        .orange { background: #fff1e4; color: #c47b25; }
        .green { background: #e7f8ef; color: #23965c; }
        .stat-card p {
          margin: 0 0 5px;
          color: #7c8798;
          font-size: 13px;
        }
        .stat-card strong {
          font-size: 24px;
        }
        .content-card {
          background: white;
          border: 1px solid #e8ebf1;
          border-radius: 14px;
          padding: 22px;
        }
        .section-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
        }
        .section-heading h2 {
          margin: 0;
          font-size: 19px;
        }
        .section-heading p {
          margin: 5px 0 0;
          color: #8490a2;
          font-size: 13px;
        }
        .filter-row {
          display: flex;
          gap: 8px;
          margin: 22px 0 15px;
          flex-wrap: wrap;
        }
        .filter {
          border: 1px solid #e0e5ed;
          background: white;
          color: #667085;
          border-radius: 8px;
          padding: 8px 14px;
          cursor: pointer;
        }
        .filter.active {
          background: #eeecff;
          color: #5145cd;
          border-color: #d7d2ff;
          font-weight: 700;
        }
        .table-wrapper {
          overflow-x: auto;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          min-width: 850px;
        }
        th {
          text-align: left;
          background: #f8f9fc;
          color: #697586;
          font-size: 12px;
          padding: 13px 12px;
          white-space: nowrap;
        }
        td {
          border-bottom: 1px solid #edf0f4;
          padding: 14px 12px;
          font-size: 13px;
          vertical-align: middle;
        }
        td strong,
        td small {
          display: block;
        }
        td small {
          color: #8490a2;
          margin-top: 4px;
        }
        .bigo-id {
          color: #5145cd !important;
        }
        .account-number {
          font-family: monospace;
          font-size: 13px;
        }
        .type-badge,
        .currency-badge,
        .status-badge {
          display: inline-block;
          border-radius: 20px;
          padding: 5px 9px;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
        }
        .type-badge.source {
          background: #e8f2ff;
          color: #2876c7;
        }
        .type-badge.recipient {
          background: #fff1e4;
          color: #bd741e;
        }
        .currency-badge {
          background: #f0f1f5;
          color: #485467;
        }
        .status-badge.active {
          background: #e6f7ed;
          color: #218653;
        }
        .status-badge.inactive {
          background: #f1f2f4;
          color: #737d8d;
        }
        .action-buttons {
          display: flex;
          gap: 6px;
        }
        .icon-button {
          border: 1px solid #e5e8ef;
          background: white;
          border-radius: 7px;
          width: 32px;
          height: 32px;
          display: grid;
          place-items: center;
          cursor: pointer;
        }
        .icon-button.edit { color: #5145cd; }
        .icon-button.toggle { color: #2876c7; }
        .icon-button.delete { color: #d04444; }
        .empty-state {
          text-align: center;
          padding: 55px 15px;
          color: #98a2b3;
        }
        .empty-state h3 {
          color: #344054;
          margin: 12px 0 5px;
        }
        .empty-state p {
          margin: 0 0 18px;
          font-size: 13px;
        }
        .success-message,
        .error-message {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 15px;
          border-radius: 9px;
          margin-bottom: 15px;
          font-size: 13px;
        }
        .success-message {
          background: #e8f8ef;
          color: #18794e;
        }
        .error-message {
          background: #fff0f0;
          color: #b42318;
        }
        .success-message button,
        .error-message button {
          margin-left: auto;
          border: 0;
          background: transparent;
          color: inherit;
          cursor: pointer;
        }
        .modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.48);
          display: flex;
          justify-content: center;
          align-items: center;
          padding: 18px;
          z-index: 100;
          overflow-y: auto;
        }
        .modal {
          width: 100%;
          max-width: 650px;
          background: white;
          border-radius: 15px;
          padding: 24px;
          max-height: 92vh;
          overflow-y: auto;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
        }
        .modal-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 22px;
        }
        .modal-header h2 {
          margin: 0;
          font-size: 20px;
        }
        .modal-header p {
          margin: 5px 0 0;
          color: #8490a2;
          font-size: 13px;
        }
        .close-button {
          border: 0;
          background: #f2f4f7;
          border-radius: 8px;
          width: 34px;
          height: 34px;
          cursor: pointer;
        }
        .form-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 15px;
        }
        .form-group {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .form-group.full {
          grid-column: 1 / -1;
        }
        .form-group label {
          font-size: 13px;
          font-weight: 650;
          color: #344054;
        }
        .form-group input,
        .form-group select,
        .form-group textarea {
          width: 100%;
          border: 1px solid #dce2eb;
          border-radius: 8px;
          padding: 10px 11px;
          font-size: 14px;
          outline: none;
          background: white;
          color: #172033;
          box-sizing: border-box;
        }
        .form-group input:focus,
        .form-group select:focus,
        .form-group textarea:focus {
          border-color: #7165dc;
          box-shadow: 0 0 0 3px rgba(81, 69, 205, 0.1);
        }
        .checkbox-group label {
          display: flex;
          flex-direction: row;
          align-items: center;
          gap: 9px;
          cursor: pointer;
        }
        .checkbox-group input {
          width: auto;
        }
        .modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 9px;
          margin-top: 22px;
        }
        .cancel-button {
          border: 1px solid #dce2eb;
          background: white;
          border-radius: 8px;
          padding: 10px 17px;
          cursor: pointer;
          color: #475467;
        }
        .form-error {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #b42318;
          background: #fff0f0;
          padding: 10px;
          border-radius: 8px;
          margin-top: 15px;
          font-size: 13px;
        }
        .loading-page {
          min-height: 70vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          color: #667085;
        }
        .spin {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        @media (max-width: 850px) {
          .stats-grid {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 600px) {
          .accounts-page {
            padding: 16px;
          }
          .page-header {
            align-items: flex-start;
            flex-direction: column;
          }
          .page-header > .primary-button {
            width: 100%;
          }
          h1 {
            font-size: 20px;
          }
          .stats-grid {
            gap: 9px;
          }
          .stat-card {
            padding: 12px;
          }
          .stat-card strong {
            font-size: 20px;
          }
          .content-card {
            padding: 14px;
          }
          .form-grid {
            grid-template-columns: 1fr;
          }
          .form-group.full {
            grid-column: auto;
          }
          .modal {
            padding: 18px;
          }
        }
      `}</style>
    </main>
  );
}
