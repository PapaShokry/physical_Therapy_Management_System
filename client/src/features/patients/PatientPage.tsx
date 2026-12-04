import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, del, post } from '../../api';
import CodePicker, { type CodeHit } from '../../ui/CodePicker';
import { useI18n } from '../../ui/i18n';
import DocumentsCard from '../documents/DocumentsCard';
import ConsentCard from '../consent/ConsentCard';
import GoalsCard from './GoalsCard';
import FeedbackCard from './FeedbackCard';

export default function PatientPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { t } = useI18n();
  const [d, setD] = useState<any>(null);
  const [outs, setOuts] = useState<any[]>([]);
  const [measures, setMeasures] = useState<any[]>([]);
  const [due, setDue] = useState<any[]>([]);
  const [picking, setPicking] = useState<CodeHit | null>(null);
  const [adding, setAdding] = useState(false);
  const [lat, setLat] = useState('');
  const [primary, setPrimary] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    api(`/api/patients/${id}`).then(setD).catch((e) => setErr(e.message));
    api(`/api/patients/${id}/outcomes`).then((r) => setOuts(r.results)).catch(() => setOuts([]));
    api(`/api/patients/${id}/reassessment-due`).then((r) => setDue(r.due)).catch(() => setDue([]));
  }, [id]);
  useEffect(() => { load(); api('/api/outcomes/measures').then((r) => setMeasures(r.measures)); }, [load]);
  if (err) return <div className="alert-banner">{err}</div>;
  if (!d) return <div>{t('common.loading')}</div>;
  const p = d.patient;

  const addDx = async () => {
    if (!picking) return;
    try {
      await post(`/api/patients/${id}/diagnoses`, { code_id: picking.id, laterality: lat || null, is_primary: primary });
      setAdding(false); setPicking(null); setLat(''); setPrimary(false); setErr(''); load();
    } catch (e: any) { alert(e.message); }
  };
  const dropDx = async (cid: number) => { if (confirm('Remove this diagnosis from the patient?')) { await del(`/api/patients/${id}/diagnoses/${cid}`); load(); } };
  const newVisit = async () => {
    const ep = d.episodes.find((e: any) => e.status === 'active');
    const r = await post(`/api/patients/${id}/encounters`, { encounter_date: new Date().toISOString().slice(0, 16).replace('T', ' '), episode_id: ep?.id ?? null, type: 'followup' });
    nav(`/visits/${r.id}`);
  };
  const byMeasure: Record<string, any[]> = {};
  outs.forEach((o) => { (byMeasure[o.code] ??= []).push({ ...o, date: o.recorded_at.slice(5, 10) }); });

  return (
    <div>
      <div className="spread"><div><h1>{p.given_name} {p.family_name} {p.is_synthetic ? <span className="chip grey">synthetic</span> : null}</h1>
        <div className="tagline"><span className="mono">{p.mrn}</span> · {p.arabic_name} · {p.sex} · DOB {p.dob} · {p.phone}</div></div>
        <button className="btn" onClick={newVisit}>{t('New visit')}</button></div>
      {p.alerts && <div className="alert-banner" style={{ margin: '12px 0' }}>Alert: {p.alerts}</div>}
      {d.restricted && <>
        <div className="card" style={{ marginTop: 14 }}><div className="muted small">{t('Your role sees contact details, appointments, money and consent. Clinical records are limited to clinicians.')}</div>
          <div style={{ marginTop: 8 }}>{p.phone} {p.email ? `· ${p.email}` : ''}</div></div>
        <div style={{ marginTop: 14 }}><ConsentCard patientId={Number(id)} /></div>
      </>}
      {!d.restricted && <>
      {due.length > 0 && (
        <div className="alert-banner" style={{ marginBottom: 12, background: 'var(--mint)', color: 'var(--teal-dark)' }}>
          Re-assessment due: {due.map((x: any) => `${x.code} (${x.readings ? 'last done' : 'never done'})`).join(', ')}. Ask the patient to complete it at this visit.
        </div>
      )}

      <div className="card" style={{ marginTop: 14 }}>
        <div className="spread"><h2>{t('patient.diagnoses')}</h2><button className="btn ghost" onClick={() => setAdding(true)}>{t('patient.addDiagnosis')}</button></div>
        <table className="t"><thead><tr><th>{t('Code')}</th><th>{t('Description')}</th><th>{t('Side')}</th><th>{t('Status')}</th><th></th></tr></thead><tbody>
          {d.diagnoses.map((x: any) => (<tr key={x.id}>
            <td className="mono" style={{ fontWeight: 700 }}>{x.code}</td><td>{x.display} {x.is_primary ? <span className="chip">primary</span> : null}</td>
            <td>{x.laterality ?? '-'}</td><td>{x.status}</td>
            <td><button className="btn danger" style={{ padding: '3px 9px' }} onClick={() => dropDx(x.id)}>{t('common.remove')}</button></td></tr>))}
          {!d.diagnoses.length && <tr><td colSpan={5} className="muted">{t('No diagnoses yet.')}</td></tr>}</tbody></table>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
        <div className="card"><h2>{t('patient.visits')}</h2><table className="t"><tbody>{d.encounters.map((e: any) => (
          <tr key={e.id}><td><Link to={`/visits/${e.id}`}>{e.encounter_date.slice(0, 10)}</Link></td><td>{e.type}</td><td><span className={`chip ${e.status === 'signed' ? '' : 'amber'}`}>{e.status}</span></td><td className="muted small">{e.diagnosis_count} dx</td></tr>))}</tbody></table></div>
        <div className="card"><h2>{t('patient.outcomes')}</h2>
          {Object.entries(byMeasure).map(([code, pts]) => (
            <div key={code} style={{ marginBottom: 10 }}><div className="small muted">{code}{pts[0].unit ? ` (${pts[0].unit})` : ''}</div>
              <ResponsiveContainer width="100%" height={90}><LineChart data={pts}><CartesianGrid stroke="#E3E8E6" vertical={false} /><XAxis dataKey="date" fontSize={10} /><YAxis fontSize={10} width={28} /><Tooltip /><Line type="monotone" dataKey="value" stroke="#0E9F8A" strokeWidth={2} dot={{ r: 2 }} /></LineChart></ResponsiveContainer></div>))}
          {!outs.length && <div className="muted">{t('No measures recorded.')}</div>}</div>
      </div>

      <div style={{ marginTop: 14 }}><GoalsCard patientId={Number(id)} measures={measures} /></div>
      <div style={{ marginTop: 14 }}><DocumentsCard patientId={Number(id)} diagnoses={d.diagnoses} visits={d.encounters} /></div>
      <div style={{ marginTop: 14 }}><FeedbackCard patientId={Number(id)} lastEncounterId={d.encounters[0]?.id} /></div>
      <div style={{ marginTop: 14 }}><ConsentCard patientId={Number(id)} /></div>
      </>}

      {adding && (<div className="modal-veil" onClick={() => setAdding(false)}><div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{t('Add diagnosis')}</h2>
        {!picking ? <CodePicker onPick={setPicking} /> : (<div>
          <div className="card" style={{ background: 'var(--mint)' }}><span className="mono" style={{ fontWeight: 700 }}>{picking.code}</span> {picking.display}</div>
          <label className="f">{t('Side')}</label><select className="input" value={lat} onChange={(e) => setLat(e.target.value)}><option value="">{t('Not applicable')}</option><option value="left">{t('Left')}</option><option value="right">{t('Right')}</option><option value="bilateral">{t('Bilateral')}</option></select>
          <label className="f"><input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} /> {t('Primary diagnosis')}</label>
          <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}><button className="btn ghost" onClick={() => setPicking(null)}>{t('Back')}</button><button className="btn" onClick={addDx}>{t('Add')}</button></div></div>)}
      </div></div>)}
    </div>
  );
}
