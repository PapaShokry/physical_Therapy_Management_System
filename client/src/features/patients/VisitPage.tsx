import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, del, patch, post } from '../../api';

export default function VisitPage() {
  const { id } = useParams();
  const [d, setD] = useState<any>(null);
  const [pd, setPd] = useState<any>(null);
  const [measures, setMeasures] = useState<any[]>([]);
  const [m, setM] = useState({ measure_id: '', value: '' });
  const [notes, setNotes] = useState<any>({});
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const v = await api(`/api/encounters/${id}`);
    setD(v); setNotes({ note_subjective: v.encounter.note_subjective ?? '', note_objective: v.encounter.note_objective ?? '', note_assessment: v.encounter.note_assessment ?? '', note_plan: v.encounter.note_plan ?? '' });
    setPd(await api(`/api/patients/${v.encounter.patient_id}`));
  }, [id]);
  useEffect(() => { load(); api('/api/outcomes/measures').then((r) => setMeasures(r.measures)); }, [load]);
  if (!d || !pd) return <div>Loading...</div>;
  const e = d.encounter; const locked = e.status === 'signed';
  const run = async (fn: () => Promise<any>) => { try { await fn(); setMsg(''); await load(); } catch (x: any) { setMsg(x.message); } };
  const linked = new Set(d.diagnoses.map((x: any) => x.condition_id));
  return (
    <div>
      <Link to={`/patients/${e.patient_id}`}>← {pd.patient.given_name} {pd.patient.family_name}</Link>
      <div className="spread" style={{ marginTop: 6 }}><h1>Visit {e.encounter_date.slice(0, 10)} <span className={`chip ${locked ? '' : 'amber'}`}>{e.status}</span></h1>
        {!locked && <button className="btn" onClick={() => run(async () => { await patch(`/api/encounters/${id}`, notes); await patch(`/api/encounters/${id}`, { status: 'signed' }); })}>Save and sign</button>}</div>
      {msg && <div className="alert-banner" style={{ margin: '8px 0' }}>{msg}</div>}
      <div className="card" style={{ marginTop: 12 }}><h2>Diagnoses addressed</h2>
        {pd.diagnoses.map((x: any) => (<label key={x.id} className="row" style={{ marginBottom: 4 }}>
          <input type="checkbox" checked={linked.has(x.id)} onChange={(ev) => run(() => ev.target.checked ? post(`/api/encounters/${id}/diagnoses`, { condition_id: x.id }) : del(`/api/encounters/${id}/diagnoses/${x.id}`))} />
          <span className="mono" style={{ fontWeight: 700 }}>{x.code}</span> {x.display}</label>))}
        {!pd.diagnoses.length && <div className="muted">Add diagnoses on the patient page first.</div>}</div>
      <div className="card" style={{ marginTop: 12 }}><h2>Session note (SOAP)</h2>
        {([['note_subjective', 'Subjective'], ['note_objective', 'Objective'], ['note_assessment', 'Assessment'], ['note_plan', 'Plan']] as const).map(([k, l]) => (
          <div key={k}><label className="f">{l}</label><textarea className="input" rows={3} disabled={locked} value={notes[k]} onChange={(ev) => setNotes({ ...notes, [k]: ev.target.value })} /></div>))}</div>
      <div className="card" style={{ marginTop: 12 }}><h2>Measures this visit</h2>
        <table className="t"><tbody>{d.outcomes.map((o: any) => (<tr key={o.id}><td>{o.measure_name}</td><td><b>{o.value}</b> {o.unit}</td><td><button className="btn danger" style={{ padding: '3px 9px' }} onClick={() => run(() => del(`/api/outcomes/results/${o.id}`))}>Remove</button></td></tr>))}</tbody></table>
        <div className="row" style={{ marginTop: 10 }}>
          <select className="input" value={m.measure_id} onChange={(ev) => setM({ ...m, measure_id: ev.target.value })}><option value="">Measure...</option>{measures.map((x) => <option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}</select>
          <input className="input" style={{ width: 100 }} placeholder="Value" value={m.value} onChange={(ev) => setM({ ...m, value: ev.target.value })} />
          <button className="btn" onClick={() => run(async () => { await post(`/api/patients/${e.patient_id}/outcomes`, { measure_id: Number(m.measure_id), value: m.value, encounter_id: Number(id), episode_id: e.episode_id, recorded_at: e.encounter_date }); setM({ measure_id: '', value: '' }); })}>Record</button></div></div>
    </div>
  );
}
