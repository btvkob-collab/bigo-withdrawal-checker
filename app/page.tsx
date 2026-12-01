'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../lib/supabase/client';
import {
  LogOut,
  RefreshCw,
  Receipt,
  CheckCircle2,
  Clock,
  Copy,
  AlertCircle,
  Pencil,
  Trash2,
  X,
  Save,
  Eraser,
  Search,
  RotateCcw,
  Filter,
  Upload,
  LayoutDashboard,
} from 'lucide-react';

type Withdrawal = {
  id: string;
  bigo_id: string;
  withdrawal_at: string;
  beans: number | null;
  amount: number | null;
  currency: string;
  agency_code: string | null;
  status: string;
  slip_path?: string | null;
};

type EditForm = {
  bigo_id: string;
  date: string;
  time: string;
  beans: string;
  amount: string;
  agency_code: string;
  status: string;
};

const PAGE_SIZE = 500;
const DELETE_BATCH_SIZE = 100;

function localDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);

  return adjusted.toISOString().slice(0, 10);
}

function localTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);

  return adjusted.toISOString().slice(11, 16);
}

export default function DashboardPage() {
  const router = useRouter();
  const supabase = createClient();

  const [records, setRecords] = useState<Withdrawal[]>([]);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Withdrawal | null>(null);

  // Search and filters
  const [searchText, setSearchText] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAgency, setFilterAgency] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [editForm, setEditForm] = useState<EditForm>({
    bigo_id: '',
    date: '',
    time: '',
    beans: '',
    amount: '',
    agency_code: '',
    status: 'unknown',
  });

  async function loadData() {
    setLoading(true);
    setError('');

    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      router.replace('/login');
      return;
    }

    setEmail(authData.user.email || '');

    const { data: profile, error: profileError } = await supabase
      .from('admin_profiles')
      .select('is_admin')
      .eq('id', authData.user.id)
      .single();

    if (profileError || !profile?.is_admin) {
      await supabase.auth.signOut();
      router.replace('/login');
      return;
    }

    // Load records in pages so filters can search beyond the latest 100.
    const allRecords: Withdrawal[] = [];
    let offset = 0;

    while (true) {
      const { data, error: queryError } = await supabase
        .from('withdrawal_records')
        .select('*')
        .order('withdrawal_at', { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (queryError) {
        setError(queryError.message);
        setLoading(false);
        return;
      }

      const page = (data || []) as Withdrawal[];
      allRecords.push(...page);

      if (page.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }

    setRecords(allRecords);
    setLoading(false);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  function startEdit(record: Withdrawal) {
    setError('');
    setNotice('');
    setEditing(record);

    setEditForm({
      bigo_id: record.bigo_id || '',
      date: localDate(record.withdrawal_at),
      time: localTime(record.withdrawal_at),
      beans: record.beans == null ? '' : String(record.beans),
      amount: record.amount == null ? '' : String(record.amount),
      agency_code: record.agency_code || '',
      status: record.status || 'unknown',
    });
  }

  function closeEdit() {
    if (busy) return;
    setEditing(null);
  }

  async function saveEdit() {
    if (!editing) return;

    const bigoId = editForm.bigo_id.trim();

    if (!bigoId) {
      setError('กรุณากรอก BIGO ID');
      return;
    }

    if (!editForm.date || !editForm.time) {
      setError('กรุณาระบุวันที่และเวลา');
      return;
    }

    const beans = editForm.beans.trim() === '' ? null : Number(editForm.beans);

    const amount =
      editForm.amount.trim() === '' ? null : Number(editForm.amount);

    if (beans !== null && (!Number.isInteger(beans) || beans < 0)) {
      setError('Beans ต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
      return;
    }

    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      setError('Amount ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      return;
    }

    const dateValue = new Date(`${editForm.date}T${editForm.time}:00`);

    if (Number.isNaN(dateValue.getTime())) {
      setError('วันที่หรือเวลาไม่ถูกต้อง');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');

    const { error: updateError } = await supabase
      .from('withdrawal_records')
      .update({
        bigo_id: bigoId,
        withdrawal_at: dateValue.toISOString(),
        beans,
        amount: amount === null ? null : Number(amount.toFixed(2)),
        agency_code: editForm.agency_code.trim() || null,
        status: editForm.status,
        currency: 'USD',
      })
      .eq('id', editing.id);

    setBusy(false);

    if (updateError) {
      setError(`แก้ไขไม่สำเร็จ: ${updateError.message}`);
      return;
    }

    setEditing(null);
    setNotice('บันทึกการแก้ไขเรียบร้อยแล้ว');
    await loadData();
  }

  async function deleteOne(record: Withdrawal) {
    const confirmed = window.confirm(
      `ยืนยันลบรายการ BIGO ID: ${record.bigo_id} ใช่หรือไม่?\n\nการลบนี้ไม่สามารถย้อนกลับได้`
    );

    if (!confirmed) return;

    setBusy(true);
    setError('');
    setNotice('');

    const { error: deleteError } = await supabase
      .from('withdrawal_records')
      .delete()
      .eq('id', record.id);

    if (deleteError) {
      setBusy(false);
      setError(`ลบรายการไม่สำเร็จ: ${deleteError.message}`);
      return;
    }

    let storageWarning = '';

    if (record.slip_path) {
      const { error: storageError } = await supabase.storage
        .from('bigo-slips')
        .remove([record.slip_path]);

      if (storageError) {
        storageWarning = ` แต่ลบรูปสลิปไม่สำเร็จ: ${storageError.message}`;
      }
    }

    setBusy(false);

    setNotice(`ลบรายการ BIGO ID ${record.bigo_id} แล้ว${storageWarning}`);

    await loadData();
  }

  async function clearAllRecords() {
    const firstConfirm = window.confirm(
      'คำเตือน!\n\nคุณกำลังจะลบรายการถอน BIGO ทั้งหมดในฐานข้อมูล\n\nต้องการดำเนินการต่อหรือไม่?'
    );

    if (!firstConfirm) return;

    const secondConfirm = window.confirm(
      'ยืนยันครั้งสุดท้าย!\n\nข้อมูลที่ลบจะไม่สามารถกู้คืนได้ และระบบจะพยายามลบรูปสลิปที่เกี่ยวข้องด้วย\n\nยืนยันล้างข้อมูลทั้งหมดหรือไม่?'
    );

    if (!secondConfirm) return;

    setBusy(true);
    setError('');
    setNotice('');

    const allRows: {
      id: string;
      slip_path: string | null;
    }[] = [];

    let offset = 0;

    while (true) {
      const { data, error: fetchError } = await supabase
        .from('withdrawal_records')
        .select('id, slip_path')
        .order('withdrawal_at', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (fetchError) {
        setBusy(false);
        setError(`อ่านรายการก่อนลบไม่สำเร็จ: ${fetchError.message}`);
        return;
      }

      const page = data || [];

      allRows.push(
        ...page.map((row) => ({
          id: row.id,
          slip_path: row.slip_path,
        }))
      );

      if (page.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }

    if (allRows.length === 0) {
      setBusy(false);
      setNotice('ไม่มีรายการให้ลบ');
      return;
    }

    for (let i = 0; i < allRows.length; i += DELETE_BATCH_SIZE) {
      const ids = allRows.slice(i, i + DELETE_BATCH_SIZE).map((row) => row.id);

      const { error: deleteError } = await supabase
        .from('withdrawal_records')
        .delete()
        .in('id', ids);

      if (deleteError) {
        setBusy(false);
        setError(
          `ลบข้อมูลได้บางส่วนแล้ว แต่หยุดที่ชุดรายการ ${i + 1}: ${
            deleteError.message
          }`
        );
        await loadData();
        return;
      }
    }

    const paths = Array.from(
      new Set(
        allRows
          .map((row) => row.slip_path)
          .filter((path): path is string => Boolean(path))
      )
    );

    let storageWarning = '';

    for (let i = 0; i < paths.length; i += DELETE_BATCH_SIZE) {
      const { error: storageError } = await supabase.storage
        .from('bigo-slips')
        .remove(paths.slice(i, i + DELETE_BATCH_SIZE));

      if (storageError) {
        storageWarning = ` ลบข้อมูลรายการแล้ว แต่ลบรูปสลิปบางส่วนไม่สำเร็จ: ${storageError.message}`;
        break;
      }
    }

    setBusy(false);
    setEditing(null);

    setNotice(
      `ลบรายการถอนทั้งหมด ${allRows.length} รายการแล้ว.${storageWarning}`
    );

    await loadData();
  }

  function resetFilters() {
    setSearchText('');
    setFilterStatus('all');
    setFilterAgency('all');
    setDateFrom('');
    setDateTo('');
  }

  const agencies = useMemo(() => {
    return Array.from(
      new Set(
        records
          .map((record) => record.agency_code)
          .filter((agency): agency is string => Boolean(agency))
      )
    ).sort();
  }, [records]);

  const filteredRecords = useMemo(() => {
    const search = searchText.trim().toLowerCase();

    return records.filter((record) => {
      const matchesSearch =
        !search ||
        record.bigo_id.toLowerCase().includes(search) ||
        (record.agency_code || '').toLowerCase().includes(search);

      const matchesStatus =
        filterStatus === 'all' || record.status === filterStatus;

      const matchesAgency =
        filterAgency === 'all' || record.agency_code === filterAgency;

      const recordDate = localDate(record.withdrawal_at);

      const matchesDateFrom = !dateFrom || recordDate >= dateFrom;

      const matchesDateTo = !dateTo || recordDate <= dateTo;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesAgency &&
        matchesDateFrom &&
        matchesDateTo
      );
    });
  }, [records, searchText, filterStatus, filterAgency, dateFrom, dateTo]);

  useEffect(() => {
    loadData();
  }, []);

  const completed = records.filter((r) => r.status === 'completed').length;

  const pending = records.filter((r) => r.status === 'pending').length;

  const totalAmount = records.reduce(
    (sum, r) => sum + Number(r.amount || 0),
    0
  );

  function formatDate(date: string) {
    return new Date(date).toLocaleString('en-GB', {
      dateStyle: 'short',
      timeStyle: 'medium',
    });
  }

  function statusLabel(status: string) {
    const labels: Record<string, string> = {
      pending: 'Pending',
      completed: 'Completed',
      failed: 'Failed',
      cancelled: 'Cancelled',
      unknown: 'Unknown',
    };

    return labels[status] || status;
  }

  if (loading) {
    return <main className="loading-page">Loading BIGO Dashboard...</main>;
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <div>
          <div className="brand-title">
            <span className="brand-icon small">B</span>
            BIGO Withdrawal Checker
          </div>
          <p className="muted">{email}</p>
        </div>

        <div className="header-actions">
          <button
            className="secondary-button"
            onClick={loadData}
            disabled={busy}
          >
            <RefreshCw size={16} /> Refresh
          </button>

          <button
            className="logout-button"
            onClick={handleLogout}
            disabled={busy}
          >
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>

      <section className="welcome">
        <h1>Withdrawal Dashboard</h1>
        <p className="muted">
          Monitor BIGO Beans withdrawal records and duplicate slips.
        </p>
      </section>

      {/* Main page navigation: internal Next.js routes, no full URL needed */}
      <nav className="page-navigation" aria-label="Main navigation">
        <button
          type="button"
          className="secondary-button nav-page-button active-nav-button"
          onClick={() => router.push('/')}
        >
          <LayoutDashboard size={17} /> Dashboard
        </button>
        <button
          type="button"
          className="primary-button nav-page-button"
          onClick={() => router.push('/upload')}
        >
          <Upload size={17} /> Upload Slip
        </button>
      </nav>

      <section className="stats-grid">
        <div className="stat-card">
          <Receipt />
          <span>Total Records</span>
          <strong>{records.length}</strong>
        </div>

        <div className="stat-card">
          <CheckCircle2 />
          <span>Completed</span>
          <strong>{completed}</strong>
        </div>

        <div className="stat-card">
          <Clock />
          <span>Pending</span>
          <strong>{pending}</strong>
        </div>

        <div className="stat-card">
          <Copy />
          <span>Total Amount (USD)</span>
          <strong>USD {totalAmount.toFixed(2)}</strong>
        </div>
      </section>

      {error && (
        <div className="error-message">
          <AlertCircle size={18} /> {error}
        </div>
      )}

      {notice && (
        <div className="success-message" role="status">
          {notice}
        </div>
      )}

      {/* Search and filters */}
      <section className="filter-card">
        <div className="filter-heading">
          <h2>
            <Filter size={18} /> Search & Filter
          </h2>
          <span>
            Showing {filteredRecords.length} of {records.length} records
          </span>
        </div>

        <div className="filter-grid">
          <label className="search-field">
            Search BIGO ID / Agency
            <div className="search-input-wrap">
              <Search size={17} />
              <input
                type="text"
                placeholder="Enter BIGO ID or Agency..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
          </label>

          <label>
            Status
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>

          <label>
            Agency
            <select
              value={filterAgency}
              onChange={(e) => setFilterAgency(e.target.value)}
            >
              <option value="all">All Agencies</option>
              {agencies.map((agency) => (
                <option key={agency} value={agency}>
                  {agency}
                </option>
              ))}
            </select>
          </label>

          <label>
            Date From
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </label>

          <label>
            Date To
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </label>

          <div className="reset-filter-wrap">
            <button
              className="secondary-button reset-filter-button"
              onClick={resetFilters}
            >
              <RotateCcw size={16} /> Reset Filters
            </button>
          </div>
        </div>
      </section>

      <section className="table-card">
        <div className="table-heading">
          <h2>Withdrawal History</h2>

          <div className="header-actions">
            <span>{filteredRecords.length} records found</span>

            <button
              className="logout-button"
              onClick={clearAllRecords}
              disabled={busy || records.length === 0}
            >
              <Eraser size={16} />
              {busy ? 'Please wait...' : 'Clear All Data'}
            </button>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="empty-state">
            <Receipt size={36} />
            <h3>No matching records</h3>
            <p>No records match your search or filter conditions.</p>
            <button className="secondary-button" onClick={resetFilters}>
              <RotateCcw size={16} /> Reset Filters
            </button>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>BIGO ID</th>
                  <th>Date / Time</th>
                  <th>Beans</th>
                  <th>Amount (USD)</th>
                  <th>Agency</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.id}>
                    <td>{record.bigo_id}</td>
                    <td>{formatDate(record.withdrawal_at)}</td>
                    <td>{record.beans?.toLocaleString() ?? '-'}</td>
                    <td>
                      {record.amount != null
                        ? `USD ${Number(record.amount).toFixed(2)}`
                        : '-'}
                    </td>
                    <td>{record.agency_code || '-'}</td>
                    <td>
                      <span className={`status status-${record.status}`}>
                        {statusLabel(record.status)}
                      </span>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button
                          className="secondary-button"
                          onClick={() => startEdit(record)}
                          disabled={busy}
                        >
                          <Pencil size={15} /> Edit
                        </button>

                        <button
                          className="logout-button"
                          onClick={() => deleteOne(record)}
                          disabled={busy}
                        >
                          <Trash2 size={15} /> Delete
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

      {editing && (
        <div className="edit-overlay">
          <div
            className="edit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-title"
          >
            <div className="edit-heading">
              <h2 id="edit-title">Edit Withdrawal Record</h2>

              <button
                className="secondary-button"
                onClick={closeEdit}
                disabled={busy}
              >
                <X size={18} />
              </button>
            </div>

            <div className="edit-grid">
              <label>
                BIGO ID
                <input
                  value={editForm.bigo_id}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      bigo_id: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Withdrawal Date
                <input
                  type="date"
                  value={editForm.date}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      date: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Withdrawal Time
                <input
                  type="time"
                  value={editForm.time}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      time: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Beans
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={editForm.beans}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      beans: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Amount (USD)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.amount}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      amount: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Agency
                <input
                  value={editForm.agency_code}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      agency_code: e.target.value,
                    })
                  }
                />
              </label>

              <label>
                Status
                <select
                  value={editForm.status}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      status: e.target.value,
                    })
                  }
                >
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="unknown">Unknown</option>
                </select>
              </label>
            </div>

            <div className="edit-actions">
              <button
                className="secondary-button"
                onClick={closeEdit}
                disabled={busy}
              >
                Cancel
              </button>

              <button
                className="primary-button"
                onClick={saveEdit}
                disabled={busy}
              >
                <Save size={16} />
                {busy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="dashboard-footer">
        BIGO Withdrawal Checker · Admin System
      </footer>

      <style jsx>{`
        .page-navigation {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin: 18px 0 20px;
        }

        .nav-page-button {
          min-height: 42px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 10px 16px;
          font: inherit;
          font-weight: 600;
          cursor: pointer;
        }

        .active-nav-button {
          border: 1px solid #cbd5e1;
          background: #f1f5f9;
          color: #1e293b;
        }

        .success-message {
          margin: 14px 0;
          padding: 12px 14px;
          border-radius: 8px;
          background: #e8f7ed;
          color: #176b36;
          overflow-wrap: anywhere;
        }

        .filter-card {
          margin: 20px 0;
          padding: 18px;
          border-radius: 12px;
          background: white;
          border: 1px solid #e2e8f0;
        }

        .filter-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          margin-bottom: 16px;
          flex-wrap: wrap;
        }

        .filter-heading h2 {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0;
          font-size: 18px;
        }

        .filter-heading span {
          color: #64748b;
          font-size: 13px;
        }

        .filter-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
        }

        .filter-grid label {
          display: flex;
          flex-direction: column;
          gap: 6px;
          color: #334155;
          font-size: 13px;
          font-weight: 600;
          min-width: 0;
        }

        .filter-grid input,
        .filter-grid select {
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
          padding: 10px 11px;
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          background: white;
          color: #172033;
          font: inherit;
        }

        .search-input-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
          padding-left: 10px;
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          color: #64748b;
        }

        .search-input-wrap input {
          border: 0;
          outline: none;
        }

        .reset-filter-wrap {
          display: flex;
          align-items: flex-end;
        }

        .reset-filter-button {
          min-height: 40px;
        }

        .action-buttons {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }

        .edit-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 18px;
          background: rgba(0, 0, 0, 0.58);
        }

        .edit-modal {
          width: min(620px, 100%);
          max-height: 90vh;
          overflow-y: auto;
          padding: 22px;
          border-radius: 14px;
          background: white;
          color: #172033;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.25);
        }

        .edit-heading,
        .edit-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .edit-heading {
          margin-bottom: 18px;
        }

        .edit-heading h2 {
          margin: 0;
          font-size: 20px;
        }

        .edit-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }

        .edit-grid label {
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 13px;
          font-weight: 600;
        }

        .edit-grid input,
        .edit-grid select {
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
          padding: 10px 11px;
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          background: white;
          color: #172033;
          font: inherit;
        }

        .edit-actions {
          justify-content: flex-end;
          margin-top: 22px;
        }

        .edit-actions button {
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }

        .primary-button {
          padding: 10px 14px;
          border: 0;
          border-radius: 7px;
          background: #2563eb;
          color: white;
          cursor: pointer;
        }

        button:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        @media (max-width: 850px) {
          .filter-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 560px) {
          .filter-grid,
          .edit-grid {
            grid-template-columns: 1fr;
          }

          .edit-modal {
            padding: 16px;
          }
        }
      `}</style>
    </main>
  );
}
