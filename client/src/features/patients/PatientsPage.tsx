import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, post } from '../../api';
import { useDebounced } from '../../ui/useDebounced';
import ImportPatients from './ImportPatients';
import { useI18n } from '../../ui/i18n';

export default function PatientsPage() {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [rows, setRows] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [f, setF] = useState<any>({ given_name: '', family_name: '' });
  const [err, setErr] = useState('');
  const load = () => api(`/api/patients?q=${encodeURIComponent(dq)}`).then((r) => setRows(r.patients));
  useEffect(() => { load(); }, [dq]);
  const save = async () => {
    try { await post('/api/patients', f); setAdding(false); setF({ given_name: '', family_name: '' }); setErr(''); load(); }
    catch (e: any) { setErr(e.message); }
  };
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <div>
      <div className="spread"><h1>{t('nav.patients')}</h1><div className="row"><button className="btn ghost" onClick={() => setImporting(true)}>{t('Import patients')}</button><button className="btn" onClick={() => setAdding(true)}>{t('New patient')}</button></div></div>
      <input className="input" style={{ margin: '12px 0' }} placeholder={t('Search name, phone, MRN or national ID')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card">
        <table className="t"><thead><tr><th>{t('MRN')}</th><th>{t('Name')}</th><th>{t('Phone')}</th><th>{t('Active episodes')}</th><th>{t('Last visit')}</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id}><td className="mono">{p.mrn}</td>
              <td><Link to={`/patients/${p.id}`}>{p.given_name} {p.family_name}</Link> {p.is_synthetic ? <span className="chip grey">synthetic</span> : null}
                {p.alerts ? <span className="chip amber" style={{ marginLeft: 6 }}>alert</span> : null}</td>
              <td>{p.phone}</td><td>{p.active_episodes}</td><td className="muted">{p.last_visit?.slice(0, 10) ?? '-'}</td></tr>))}
            {!rows.length && <tr><td colSpan={5} className="muted">{t('No patients found.')}</td></tr>}</tbody></table>
      </div>
      {importing && <ImportPatients onClose={() => setImporting(false)} onDone={load} />}
      {adding && (
        <div className="modal-veil" onClick={() => setAdding(false)}><div className="modal" onClick={(e) => e.stopPropagation()}>
          <h2>{t('New patient')}</h2>
          <div className="row"><div style={{ flex: 1 }}><label className="f">{t('Given name')}</label><input className="input" value={f.given_name} onChange={set('given_name')} /></div>
            <div style={{ flex: 1 }}><label className="f">{t('Family name')}</label><input className="input" value={f.family_name} onChange={set('family_name')} /></div></div>
          <label className="f">{t('Arabic name')}</label><input className="input" dir="rtl" value={f.arabic_name ?? ''} onChange={set('arabic_name')} />
          <div className="row"><div style={{ flex: 1 }}><label className="f">{t('Date of birth')}</label><input className="input" type="date" value={f.dob ?? ''} onChange={set('dob')} /></div>
            <div style={{ flex: 1 }}><label className="f">{t('Sex')}</label><select className="input" value={f.sex ?? ''} onChange={set('sex')}><option value="">-</option><option value="male">{t('Male')}</option><option value="female">{t('Female')}</option></select></div></div>
          <label className="f">{t('Phone')}</label><input className="input" value={f.phone ?? ''} onChange={set('phone')} />
          <label className="f">{t('Alerts (allergies, contraindications)')}</label><input className="input" value={f.alerts ?? ''} onChange={set('alerts')} />
          {err && <div className="alert-banner" style={{ marginTop: 10 }}>{err}</div>}
          <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}><button className="btn ghost" onClick={() => setAdding(false)}>{t('Cancel')}</button><button className="btn" onClick={save}>{t('Save')}</button></div>
        </div></div>
      )}
    </div>
  );
}
