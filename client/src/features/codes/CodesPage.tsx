import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import CodePicker from '../../ui/CodePicker';
import { useDebounced } from '../../ui/useDebounced';
import { useI18n } from '../../ui/i18n';

export default function CodesPage() {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [usage, setUsage] = useState<any[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [pts, setPts] = useState<any[]>([]);
  const [systems, setSystems] = useState<any[]>([]);
  useEffect(() => { api(`/api/codes/usage?q=${encodeURIComponent(dq)}`).then((r) => setUsage(r.usage)); }, [dq]);
  useEffect(() => { api('/api/codes/systems').then((r) => setSystems(r.systems)); }, []);
  useEffect(() => { if (sel) api(`/api/codes/usage/${sel}`).then((r) => setPts(r.patients)); }, [sel]);
  return (
    <div>
      <h1>{t('nav.codes')}</h1>
      <div className="tagline">{systems.map((s) => `${s.name} ${s.version}: ${s.codes.toLocaleString()} codes`).join(' · ')}. CPT is not bundled; import codes you license.</div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
        <div className="card"><h2>{t('Look up a code')}</h2><CodePicker onPick={(c) => setSel(c.code)} />
          <p className="muted small">{t('Pick a code to see which patients carry it.')}</p></div>
        <div className="card"><h2>{t('Codes in use at this clinic')}</h2>
          <input className="input" placeholder={t('Filter by code or term')} value={q} onChange={(e) => setQ(e.target.value)} />
          <table className="t" style={{ marginTop: 8 }}><thead><tr><th>{t('Code')}</th><th>{t('Description')}</th><th>{t('Patients')}</th><th>{t('Visits')}</th></tr></thead><tbody>
            {usage.map((u) => (<tr key={u.code} style={{ cursor: 'pointer' }} onClick={() => setSel(u.code)}><td className="mono" style={{ fontWeight: 700 }}>{u.code}</td><td>{u.display}</td><td>{u.patients}</td><td>{u.visits_linked}</td></tr>))}</tbody></table></div>
      </div>
      {sel && <div className="card" style={{ marginTop: 14 }}><h2>{t('Patients with')} <span className="mono">{sel}</span></h2>
        <table className="t"><tbody>{pts.map((p) => (<tr key={p.condition_id}><td><Link to={`/patients/${p.patient_id}`}>{p.given_name} {p.family_name}</Link></td><td className="mono">{p.mrn}</td><td>{p.laterality ?? '-'}</td><td>{p.status}</td><td>{p.visits_linked} visits</td></tr>))}
          {!pts.length && <tr><td className="muted">{t('No patients carry this code.')}</td></tr>}</tbody></table></div>}
    </div>
  );
}
