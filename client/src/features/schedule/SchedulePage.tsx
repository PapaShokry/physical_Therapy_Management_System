import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, patch, post } from '../../api';
import { useI18n } from '../../ui/i18n';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStart = (d: Date) => addDays(d, -((d.getDay() + 1) % 7)); // weeks start Saturday (Egypt)
const chip: Record<string, string> = { scheduled: '', arrived: '', completed: 'grey', no_show: 'amber', cancelled: 'grey' };

export default function SchedulePage() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [start, setStart] = useState(weekStart(new Date()));
  const [pract, setPract] = useState('');
  const [practs, setPracts] = useState<any[]>([]);
  const [appts, setAppts] = useState<any[]>([]);
  const [unbooked, setUnbooked] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [error, setError] = useState('');
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  const load = () => {
    api(`/api/appointments?from=${iso(days[0])}&to=${iso(days[6])}${pract ? `&practitioner_id=${pract}` : ''}`).then((r) => setAppts(r.appointments));
    api('/api/appointments/unbooked').then((r) => setUnbooked(r.patients));
  };
  useEffect(() => { api('/api/practitioners').then((r) => setPracts(r.practitioners)); api('/api/patients').then((r) => setPatients(r.patients)); }, []);
  useEffect(load, [start, pract]);

  const openForm = (patient_id = '', day = iso(new Date())) =>
    setForm({ patient_id, day, from: '09:00', to: '09:45', visit_type: 'followup', practitioner_id: pract || '', room: '' });
  const save = async (allow = false) => {
    setError('');
    try {
      await post('/api/appointments', {
        patient_id: Number(form.patient_id), practitioner_id: form.practitioner_id ? Number(form.practitioner_id) : undefined,
        starts_at: `${form.day}T${form.from}`, ends_at: `${form.day}T${form.to}`, visit_type: form.visit_type, room: form.room || undefined, allow_overlap: allow,
      });
      setForm(null); load();
    } catch (e: any) { setError(e.message); }
  };
  const setStatus = async (id: number, status: string) => { await patch(`/api/appointments/${id}`, { status }); load(); };
  const checkIn = async (id: number) => { const r = await post(`/api/appointments/${id}/check-in`, {}); nav(`/visits/${r.encounter_id}`); };

  return (
    <div>
      <div className="spread"><h1>{t('nav.schedule')}</h1><button className="btn" onClick={() => openForm()}>{t('New appointment')}</button></div>
      <div className="row" style={{ margin: '12px 0' }}>
        <button className="btn ghost" onClick={() => setStart(addDays(start, -7))}>{t('Previous week')}</button>
        <button className="btn ghost" onClick={() => setStart(weekStart(new Date()))}>{t('This week')}</button>
        <button className="btn ghost" onClick={() => setStart(addDays(start, 7))}>{t('Next week')}</button>
        <select className="input" style={{ width: 220 }} value={pract} onChange={(e) => setPract(e.target.value)}>
          <option value="">{t('All practitioners')}</option>{practs.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
        {days.map((d) => {
          const list = appts.filter((a) => a.starts_at.startsWith(iso(d)));
          return (
            <div className="card" key={iso(d)} style={{ minHeight: 140, padding: 10 }}>
              <div className="spread"><b className="small">{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                <button className="btn ghost" style={{ padding: '0 6px' }} aria-label="Add" onClick={() => openForm('', iso(d))}>+</button></div>
              {list.length === 0 && <div className="muted small" style={{ marginTop: 8 }}>{t('No appointments')}</div>}
              {list.map((a) => (
                <div key={a.id} style={{ borderTop: '1px solid #E3E8E6', marginTop: 8, paddingTop: 6, opacity: ['cancelled', 'no_show'].includes(a.status) ? 0.6 : 1 }}>
                  <div className="mono small">{a.starts_at.slice(11)}-{a.ends_at.slice(11)} {a.room ?? ''}</div>
                  <Link to={`/patients/${a.patient_id}`}>{a.given_name} {a.family_name}</Link>
                  <div className="small muted">{a.visit_type} - {a.practitioner}</div>
                  <span className={`chip ${chip[a.status]}`}>{a.status.replace('_', ' ')}</span>
                  <div className="row" style={{ marginTop: 4, flexWrap: 'wrap' }}>
                    {a.encounter_id ? <Link to={`/visits/${a.encounter_id}`} className="small">{t('Open visit')}</Link>
                      : a.status === 'scheduled' && <button className="btn" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => checkIn(a.id)}>{t('Check in')}</button>}
                    {a.status === 'scheduled' && <>
                      <button className="btn ghost" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setStatus(a.id, 'no_show')}>{t('No-show')}</button>
                      <button className="btn ghost" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setStatus(a.id, 'cancelled')}>{t('Cancel')}</button></>}
                  </div>
                </div>))}
            </div>);
        })}
      </div>
      <div className="card" style={{ marginTop: 14 }}><h2>{t('Active patients with nothing booked')}</h2>
        {unbooked.length === 0 ? <div className="muted small">{t('Everyone with an active episode has a future appointment.')}</div> :
          <table className="t"><thead><tr><th>{t('Patient')}</th><th>{t('MRN')}</th><th>{t('Last visit')}</th><th></th></tr></thead><tbody>
            {unbooked.map((p) => (<tr key={p.id}><td><Link to={`/patients/${p.id}`}>{p.given_name} {p.family_name}</Link></td><td className="mono">{p.mrn}</td><td>{p.last_visit?.slice(0, 10) ?? '-'}</td>
              <td><button className="btn ghost" onClick={() => openForm(String(p.id))}>{t('Book')}</button></td></tr>))}</tbody></table>}
      </div>
      {form && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="card" style={{ width: 420 }}>
            <h2>{t('New appointment')}</h2>
            <label className="small">{t('Patient')}<select className="input" value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })}>
              <option value="">{t('Choose...')}</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.given_name} {p.family_name} ({p.mrn})</option>)}</select></label>
            <label className="small">{t('Practitioner')}<select className="input" value={form.practitioner_id} onChange={(e) => setForm({ ...form, practitioner_id: e.target.value })}>
              <option value="">{t('Me')}</option>{practs.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
            <div className="row">
              <label className="small">{t('Day')}<input className="input" type="date" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} /></label>
              <label className="small">{t('From')}<input className="input" type="time" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
              <label className="small">{t('To')}<input className="input" type="time" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></label></div>
            <div className="row">
              <label className="small">{t('Type')}<select className="input" value={form.visit_type} onChange={(e) => setForm({ ...form, visit_type: e.target.value })}>
                {['evaluation', 'followup', 'reassessment', 'discharge'].map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="small">{t('Room')}<input className="input" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} /></label></div>
            {error && <div style={{ color: '#B3261E', margin: '8px 0' }}>{error}</div>}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" disabled={!form.patient_id} onClick={() => save(false)}>{t('Book')}</button>
              {error.includes('already booked') && <button className="btn ghost" onClick={() => save(true)}>{t('Book anyway')}</button>}
              <button className="btn ghost" onClick={() => setForm(null)}>{t('Cancel')}</button></div>
          </div></div>)}
    </div>
  );
}
