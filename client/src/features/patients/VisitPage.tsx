import { useI18n } from '../../ui/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, del, patch, post } from '../../api';

export default function VisitPage() {
  const { t } = useI18n();
  const { id } = useParams();
  const [d, setD] = useState<any>(null);
  const [pd, setPd] = useState<any>(null);
  const [measures, setMeasures] = useState<any[]>([]);
  const [interventions, setInterventions] = useState<any[]>([]);
  const [payers, setPayers] = useState<any[]>([]);
  const [m, setM] = useState({ measure_id: '', value: '' });
  const [iv, setIv] = useState({ intervention_id: '', minutes: '', payer_id: '' });
  const [notes, setNotes] = useState<any>({});
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const v = await api(`/api/encounters/${id}`);
    setD(v); setNotes({ note_subjective: v.encounter.note_subjective ?? '', note_objective: v.encounter.note_objective ?? '', note_assessment: v.encounter.note_assessment ?? '', note_plan: v.encounter.note_plan ?? '' });
    setPd(await api(`/api/patients/${v.encounter.patient_id}`));
  }, [id]);
  useEffect(() => {
    load();
    api('/api/outcomes/measures').then((r) => setMeasures(r.measures));
    api('/api/interventions').then((r) => setInterventions(r.interventions));
    api('/api/payers').then((r) => setPayers(r.payers));
  }, [load]);
  if (!d || !pd) return <div>{t('Loading...')}</div>;
  const e = d.encounter; const locked = e.status === 'signed';
  const run = async (fn: () => Promise<any>) => { try { await fn(); setMsg(''); await load(); } catch (x: any) { setMsg(x.message); } };
  const linked = new Set(d.diagnoses.map((x: any) => x.condition_id));
  const performed = d.interventions ?? [];
  const totalUnits = performed.reduce((s: number, p: any) => s + (p.units ?? 0), 0);
  const totalMinutes = performed.reduce((s: number, p: any) => s + (p.minutes ?? 0), 0);
  return (
    <div>
      <Link to={`/patients/${e.patient_id}`}>← {pd.patient.given_name} {pd.patient.family_name}</Link>
      <div className="spread" style={{ marginTop: 6 }}><h1>Visit {e.encounter_date.slice(0, 10)} <span className={`chip ${locked ? '' : 'amber'}`}>{e.status}</span></h1>
        {!locked && <button className="btn" onClick={() => run(async () => { await patch(`/api/encounters/${id}`, notes); await patch(`/api/encounters/${id}`, { status: 'signed' }); })}>{t('Save and sign')}</button>}</div>
      {msg && <div className="alert-banner" style={{ margin: '8px 0' }}>{msg}</div>}
      <div className="card" style={{ marginTop: 12 }}><h2>{t('Diagnoses addressed')}</h2>
        {pd.diagnoses.map((x: any) => (<label key={x.id} className="row" style={{ marginBottom: 4 }}>
          <input type="checkbox" checked={linked.has(x.id)} onChange={(ev) => run(() => ev.target.checked ? post(`/api/encounters/${id}/diagnoses`, { condition_id: x.id }) : del(`/api/encounters/${id}/diagnoses/${x.id}`))} />
          <span className="mono" style={{ fontWeight: 700 }}>{x.code}</span> {x.display}</label>))}
        {!pd.diagnoses.length && <div className="muted">{t('Add diagnoses on the patient page first.')}</div>}</div>
      <div className="card" style={{ marginTop: 12 }}><h2>{t('Session note (SOAP)')}</h2>
        {([['note_subjective', 'Subjective'], ['note_objective', 'Objective'], ['note_assessment', 'Assessment'], ['note_plan', 'Plan']] as const).map(([k, l]) => (
          <div key={k}><label className="f">{l}</label><textarea className="input" rows={3} disabled={locked} value={notes[k]} onChange={(ev) => setNotes({ ...notes, [k]: ev.target.value })} /></div>))}</div>
      <div className="card" style={{ marginTop: 12 }}><h2>{t('Measures this visit')}</h2>
        <table className="t"><tbody>{d.outcomes.map((o: any) => (<tr key={o.id}><td>{o.measure_name}</td><td><b>{o.value}</b> {o.unit}</td><td><button className="btn danger" style={{ padding: '3px 9px' }} onClick={() => run(() => del(`/api/outcomes/results/${o.id}`))}>{t('Remove')}</button></td></tr>))}</tbody></table>
        <div className="row" style={{ marginTop: 10 }}>
          <select className="input" value={m.measure_id} onChange={(ev) => setM({ ...m, measure_id: ev.target.value })}><option value="">{t('Measure...')}</option>{measures.map((x) => <option key={x.id} value={x.id}>{x.code} - {x.name}</option>)}</select>
          <input className="input" style={{ width: 100 }} placeholder={t('Value')} value={m.value} onChange={(ev) => setM({ ...m, value: ev.target.value })} />
          <button className="btn" onClick={() => run(async () => { await post(`/api/patients/${e.patient_id}/outcomes`, { measure_id: Number(m.measure_id), value: m.value, encounter_id: Number(id), episode_id: e.episode_id, recorded_at: e.encounter_date }); setM({ measure_id: '', value: '' }); })}>{t('Record')}</button></div></div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="spread"><h2>{t('Interventions and units')}</h2><div className="small muted">{totalMinutes} min · {totalUnits} units</div></div>
        <table className="t"><thead><tr><th>{t('Intervention')}</th><th>{t('Minutes')}</th><th>{t('Units')}</th><th>{t('Payer')}</th><th></th></tr></thead><tbody>
          {performed.map((p: any) => (<tr key={p.id}><td>{p.name}{p.code ? <span className="mono small"> · {p.code}</span> : null}</td><td>{p.minutes ?? '-'}</td><td><b>{p.units}</b></td><td className="small">{p.payer ?? 'No payer set'}</td>
            <td>{!locked && <button className="btn danger" style={{ padding: '3px 9px' }} onClick={() => run(() => del(`/api/interventions/performed/${p.id}`))}>{t('Remove')}</button>}</td></tr>))}
          {!performed.length && <tr><td colSpan={5} className="muted">{t('Nothing logged yet.')}</td></tr>}
        </tbody></table>
        {!locked && <div className="row" style={{ marginTop: 10 }}>
          <select className="input" value={iv.intervention_id} onChange={(ev) => {
            const chosen = interventions.find((x) => String(x.id) === ev.target.value);
            setIv({ ...iv, intervention_id: ev.target.value, minutes: chosen?.default_minutes ? String(chosen.default_minutes) : iv.minutes });
          }}><option value="">{t('Intervention...')}</option>{interventions.map((x) => <option key={x.id} value={x.id}>{x.name}{x.default_minutes ? ` (${x.default_minutes} min)` : ''}</option>)}</select>
          <input className="input" style={{ width: 90 }} placeholder="min" value={iv.minutes} onChange={(ev) => setIv({ ...iv, minutes: ev.target.value })} />
          <select className="input" style={{ width: 200 }} value={iv.payer_id} onChange={(ev) => setIv({ ...iv, payer_id: ev.target.value })}>
            <option value="">{t('Payer: none')}</option>{payers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <button className="btn" onClick={() => run(async () => {
            await post(`/api/encounters/${id}/interventions`, { intervention_id: Number(iv.intervention_id), minutes: iv.minutes === '' ? null : Number(iv.minutes), payer_id: iv.payer_id ? Number(iv.payer_id) : null });
            setIv({ intervention_id: '', minutes: '', payer_id: iv.payer_id });
          })}>{t('Log')}</button>
        </div>}
      </div>
    </div>
  );
}
