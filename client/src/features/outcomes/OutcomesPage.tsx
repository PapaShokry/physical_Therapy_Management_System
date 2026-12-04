import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../api';
import { useI18n } from '../../ui/i18n';

export default function OutcomesPage() {
  const { t } = useI18n();
  const [measures, setMeasures] = useState<any[]>([]);
  const [code, setCode] = useState('NPRS');
  const [d, setD] = useState<any>(null);
  useEffect(() => { api('/api/outcomes/measures').then((r) => setMeasures(r.measures)); }, []);
  useEffect(() => { api(`/api/outcomes/compare?measure=${code}`).then(setD); }, [code]);
  const rows = d?.patients ?? [];
  return (
    <div>
      <h1>{t('nav.outcomes')}</h1><div className="tagline">{t('First reading against latest, per patient. Positive change always means better.')}</div>
      <select className="input" style={{ width: 320, margin: '12px 0' }} value={code} onChange={(e) => setCode(e.target.value)}>{measures.map((m) => <option key={m.code} value={m.code}>{m.code} - {m.name}</option>)}</select>
      {d && <>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div className="card"><div className="muted small">{t('Patients measured')}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{d.summary.patients}</div></div>
          <div className="card"><div className="muted small">{t('Average improvement')}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{d.summary.avg_improvement ?? '-'} {d.measure.unit}</div></div>
          <div className="card"><div className="muted small">Reached MCID{d.measure.mcid != null ? ` (${d.measure.mcid})` : ''}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{d.summary.mcid_share != null ? `${d.summary.mcid_share}%` : 'n/a'}</div></div></div>
        <div className="card" style={{ marginTop: 14 }}><h2>{t('Improvement per patient')}</h2>
          <ResponsiveContainer width="100%" height={220}><BarChart data={rows}><CartesianGrid stroke="#E3E8E6" vertical={false} /><XAxis dataKey="mrn" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Bar dataKey="improvement" fill="#0E9F8A" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        <div className="card" style={{ marginTop: 14 }}>
          <table className="t"><thead><tr><th>{t('Patient')}</th><th>{t('Dx')}</th><th>{t('Readings')}</th><th>{t('First')}</th><th>{t('Latest')}</th><th>{t('Change')}</th><th>{t('MCID')}</th></tr></thead><tbody>
            {rows.map((r: any) => (<tr key={r.patient_id}><td><Link to={`/patients/${r.patient_id}`}>{r.name}</Link></td><td className="mono">{r.primary_diagnosis}</td><td>{r.readings}</td><td>{r.first}</td><td>{r.last}</td><td><b>{r.improvement}</b></td><td>{r.mcid_reached == null ? '-' : r.mcid_reached ? <span className="chip">reached</span> : <span className="chip amber">not yet</span>}</td></tr>))}</tbody></table>
          {d.measure.license_note && <p className="muted small">{d.measure.license_note}</p>}</div></>}
    </div>
  );
}
