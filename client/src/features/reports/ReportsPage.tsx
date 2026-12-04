import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../ui/i18n';

const egp = (minor: number) => `${(minor / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} EGP`;
const today = () => new Date().toISOString().slice(0, 10);

export default function ReportsPage() {
  const { t } = useI18n();
  const [range, setRange] = useState({ from: today().slice(0, 8) + '01', to: today() });
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { setErr(''); api(`/api/reports/overview?from=${range.from}&to=${range.to}`).then(setD).catch((e) => { setD(null); setErr(e.message); }); }, [range.from, range.to]);
  const q = `from=${range.from}&to=${range.to}`;
  const totalVisits = d ? d.visits_by_type.reduce((s: number, r: any) => s + r.n, 0) : 0;
  return (
    <div>
      <h1>{t('nav.reports')}</h1>
      <div className="tagline">{t('Visits, diagnoses, attendance and revenue for a date range. CSV exports carry the MRN, not names.')}</div>
      <div className="row" style={{ margin: '12px 0', flexWrap: 'wrap' }}>
        <label className="small">{t('From')} <input className="input" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
        <label className="small">{t('To')} <input className="input" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
        {['visits', 'appointments', 'invoices'].map((n) => <a key={n} className="btn ghost" href={`/api/reports/export/${n}?${q}`}>Export {n} CSV</a>)}
      </div>
      {err && <div style={{ color: '#B3261E' }}>{err}</div>}
      {d && <>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${d.revenue ? 4 : 3}, 1fr)` }}>
          <div className="card"><div className="muted small">{t('Visits')}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{totalVisits}</div></div>
          <div className="card"><div className="muted small">{t('New patients')}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{d.new_patients}</div></div>
          <div className="card"><div className="muted small">{t('No-show rate')}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{d.appointments.no_show_rate == null ? 'n/a' : `${d.appointments.no_show_rate}%`}</div></div>
          {d.revenue && <div className="card"><div className="muted small">{t('Revenue earned')}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{egp(d.revenue.total)}</div></div>}
        </div>
        <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
          <div className="card"><h2>{t('Visits by type')}</h2><table className="t"><tbody>{d.visits_by_type.map((r: any) => <tr key={r.type}><td>{r.type}</td><td>{r.n}</td></tr>)}</tbody></table></div>
          <div className="card"><h2>{t('By practitioner')}</h2><table className="t"><thead><tr><th>{t('Name')}</th><th>{t('Visits')}</th><th>{t('Patients')}</th><th>{t('Unsigned')}</th></tr></thead><tbody>{d.by_practitioner.map((r: any) => <tr key={r.full_name}><td>{r.full_name}</td><td>{r.visits}</td><td>{r.patients}</td><td>{r.unsigned}</td></tr>)}</tbody></table></div>
        </div>
        <div className="card" style={{ marginTop: 14 }}><h2>{t('Top diagnoses')}</h2>
          <table className="t"><thead><tr><th>{t('Code')}</th><th>{t('Description')}</th><th>{t('Visits')}</th><th>{t('Patients')}</th></tr></thead><tbody>{d.top_diagnoses.map((r: any) => <tr key={r.code}><td className="mono">{r.code}</td><td>{r.display}</td><td>{r.visits}</td><td>{r.patients}</td></tr>)}</tbody></table></div>
      </>}
    </div>
  );
}
