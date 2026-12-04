import { useEffect, useState } from 'react';
import { api, post, put } from '../../api';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../../ui/i18n';

const egp = (minor: number) => `${(minor / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EGP`;
const toMinor = (s: string) => Math.round(parseFloat(s) * 100);
const today = () => new Date().toISOString().slice(0, 10);

export default function MoneyPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const canWrite = user?.role === 'owner' || user?.role === 'frontdesk';
  const isOwner = user?.role === 'owner';
  const [patients, setPatients] = useState<any[]>([]);
  const [pid, setPid] = useState('');
  const [m, setM] = useState<any>(null);
  const [packages, setPackages] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [range, setRange] = useState({ from: today().slice(0, 8) + '01', to: today() });
  const [summary, setSummary] = useState<any>(null);
  const [comm, setComm] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [dep, setDep] = useState('');
  const [line, setLine] = useState({ description: 'Physiotherapy session', quantity: '1', price: '' });
  const [payAmt, setPayAmt] = useState<Record<number, string>>({});

  const guard = async (fn: () => Promise<any>) => { setMsg(''); try { await fn(); } catch (e: any) { setMsg(e.message); } };
  const loadPatient = () => pid && api(`/api/patients/${pid}/money`).then(setM).catch((e) => setMsg(e.message));
  const loadAll = () => {
    api('/api/invoices').then((r) => setInvoices(r.invoices)).catch(() => {});
    api('/api/packages').then((r) => setPackages(r.packages)).catch(() => {});
    api(`/api/money/summary?from=${range.from}&to=${range.to}`).then(setSummary).catch(() => setSummary(null));
    if (isOwner) api(`/api/money/commissions?from=${range.from}&to=${range.to}`).then(setComm).catch(() => {});
  };
  useEffect(() => { api('/api/patients').then((r) => setPatients(r.patients)); }, []);
  useEffect(loadAll, [range.from, range.to]);
  useEffect(() => { loadPatient(); }, [pid]);
  const refresh = () => { loadAll(); loadPatient(); };

  return (
    <div>
      <h1>{t('nav.money')}</h1>
      <div className="tagline">{t('Amounts are stored in piasters and shown in EGP. Prepaid balance is a ledger, never an editable number.')}</div>
      {msg && <div style={{ color: '#B3261E', margin: '8px 0' }}>{msg}</div>}
      <div className="row" style={{ margin: '12px 0' }}>
        <label className="small">{t('From')} <input className="input" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
        <label className="small">{t('To')} <input className="input" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
      </div>
      {summary && (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {[['Received', summary.received], ['Deposits in range', summary.deposits], ['Unpaid invoices', summary.outstanding_invoices], ['Prepaid owed to patients', summary.prepaid_liability]].map(([l, v]) => (
            <div className="card" key={l as string}><div className="muted small">{l}</div><div style={{ fontSize: 22, fontWeight: 700 }}>{egp(v as number)}</div></div>))}
        </div>)}

      <div className="card" style={{ marginTop: 14 }}><h2>{t('Patient account')}</h2>
        <select className="input" style={{ width: 340 }} value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">{t('Choose patient...')}</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.given_name} {p.family_name} ({p.mrn})</option>)}</select>
        {m && <>
          <div style={{ margin: '10px 0' }}>Prepaid balance: <b>{egp(m.balance)}</b></div>
          {canWrite && <div className="row" style={{ flexWrap: 'wrap' }}>
            <input className="input" style={{ width: 120 }} placeholder={t('Deposit EGP')} value={dep} onChange={(e) => setDep(e.target.value)} />
            <button className="btn" disabled={!dep} onClick={() => guard(async () => { await post(`/api/patients/${pid}/deposits`, { amount: toMinor(dep), method: 'cash' }); setDep(''); refresh(); })}>{t('Add cash deposit')}</button>
            {packages.map((p) => (<button key={p.id} className="btn ghost" onClick={() => guard(async () => { await post(`/api/patients/${pid}/packages`, { package_def_id: p.id, method: m.balance >= p.price ? 'prepaid' : 'cash' }); refresh(); })}>Sell {p.name} ({egp(p.price)})</button>))}
          </div>}
          <table className="t" style={{ marginTop: 10 }}><thead><tr><th>{t('Package')}</th><th>{t('Remaining')}</th><th>{t('Expires')}</th><th></th></tr></thead><tbody>
            {m.packages.map((p: any) => (<tr key={p.id}><td>{p.name}</td><td>{p.remaining} of {p.sessions_total}</td><td>{p.expires_on ?? '-'}</td>
              <td>{p.remaining > 0 && <button className="btn ghost" onClick={() => guard(async () => { await post(`/api/patient-packages/${p.id}/use`, {}); refresh(); })}>{t('Use a session')}</button>}</td></tr>))}</tbody></table>
          {canWrite && <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <input className="input" style={{ width: 220 }} value={line.description} onChange={(e) => setLine({ ...line, description: e.target.value })} />
            <input className="input" style={{ width: 60 }} value={line.quantity} onChange={(e) => setLine({ ...line, quantity: e.target.value })} />
            <input className="input" style={{ width: 110 }} placeholder={t('Price EGP')} value={line.price} onChange={(e) => setLine({ ...line, price: e.target.value })} />
            <button className="btn" disabled={!line.price} onClick={() => guard(async () => { await post('/api/invoices', { patient_id: Number(pid), lines: [{ description: line.description, quantity: Number(line.quantity), unit_price: toMinor(line.price) }] }); setLine({ ...line, price: '' }); refresh(); })}>{t('Create invoice')}</button>
          </div>}
        </>}
      </div>

      <div className="card" style={{ marginTop: 14 }}><h2>{t('Invoices')}</h2>
        <table className="t"><thead><tr><th>{t('Number')}</th><th>{t('Patient')}</th><th>{t('Total')}</th><th>{t('Paid')}</th><th>{t('Status')}</th><th></th></tr></thead><tbody>
          {invoices.map((i) => (<tr key={i.id}><td className="mono">{i.number}</td><td>{i.given_name} {i.family_name}</td><td>{egp(i.total)}</td><td>{egp(i.paid)}</td><td><span className={`chip ${i.status === 'paid' ? '' : i.status === 'void' ? 'grey' : 'amber'}`}>{i.status}</span></td>
            <td>{canWrite && i.status === 'issued' && <div className="row">
              <input className="input" style={{ width: 90 }} placeholder="EGP" value={payAmt[i.id] ?? ''} onChange={(e) => setPayAmt({ ...payAmt, [i.id]: e.target.value })} />
              {['cash', 'card', 'prepaid'].map((meth) => (<button key={meth} className="btn ghost" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => guard(async () => { await post(`/api/invoices/${i.id}/payments`, { amount: payAmt[i.id] ? toMinor(payAmt[i.id]) : i.total - i.paid, method: meth }); refresh(); })}>{meth}</button>))}
              {i.paid === 0 && <button className="btn ghost" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => guard(async () => { await post(`/api/invoices/${i.id}/void`, {}); refresh(); })}>void</button>}</div>}</td></tr>))}</tbody></table>
        <div className="muted small">{t('Leave the amount empty to pay the full outstanding balance.')}</div>
      </div>

      {isOwner && comm && (
        <div className="card" style={{ marginTop: 14 }}><h2>{t('Commission')}</h2>
          <div className="muted small">{t('Counts service invoices fully paid in range, plus package sessions delivered in range. Package sales are counted when sessions are used.')}</div>
          <table className="t"><thead><tr><th>{t('Practitioner')}</th><th>{t('Invoices')}</th><th>{t('Packages')}</th><th>{t('Revenue')}</th><th>{t('Percent')}</th><th>{t('Commission')}</th></tr></thead><tbody>
            {comm.practitioners.map((p: any) => (<tr key={p.practitioner_id}><td>{p.full_name}</td><td>{egp(p.invoice_revenue)}</td><td>{egp(p.package_revenue)}</td><td>{egp(p.revenue)}</td>
              <td><input className="input" style={{ width: 60 }} defaultValue={p.percent} onBlur={(e) => guard(async () => { await put(`/api/practitioners/${p.practitioner_id}/commission`, { percent: Number(e.target.value) }); loadAll(); })} /></td><td><b>{egp(p.commission)}</b></td></tr>))}</tbody></table>
        </div>)}
    </div>
  );
}
