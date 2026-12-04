import { useI18n } from '../../ui/i18n';
import { useCallback, useEffect, useState } from 'react';
import { api, patch, post } from '../../api';

export default function GoalsCard({ patientId, measures }: { patientId: number; measures: any[] }) {
  const { t } = useI18n();
  const [goals, setGoals] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState<any>({ title: '', measure_id: '', baseline: '', target: '', due_date: '' });
  const load = useCallback(() => api(`/api/patients/${patientId}/goals`).then((r) => setGoals(r.goals)), [patientId]);
  useEffect(() => { load(); }, [load]);

  const pct = (g: any) => {
    if (g.baseline == null || g.target == null || g.latest == null) return null;
    const span = g.target - g.baseline;
    if (span === 0) return null;
    return Math.max(0, Math.min(100, Math.round(((g.latest - g.baseline) / span) * 100)));
  };

  return (
    <div className="card">
      <div className="spread"><h2>{t('Goals')}</h2><button className="btn ghost" onClick={() => setAdding(!adding)}>{t('Add goal')}</button></div>
      <table className="t"><thead><tr><th>{t('Goal')}</th><th>{t('Measure')}</th><th>{t('Baseline')}</th><th>{t('Latest')}</th><th>{t('Target')}</th><th>{t('Progress')}</th><th></th></tr></thead><tbody>
        {goals.map((g) => {
          const p = pct(g);
          return (<tr key={g.id}>
            <td>{g.title}</td>
            <td className="mono small">{g.measure_code ?? '-'}</td>
            <td>{g.baseline ?? '-'}</td>
            <td><b>{g.latest ?? '-'}</b></td>
            <td>{g.target ?? '-'}</td>
            <td style={{ minWidth: 110 }}>{p == null ? <span className="muted small">-</span> : (
              <div style={{ background: '#EEF1F0', borderRadius: 6, height: 8 }}><div style={{ width: `${p}%`, background: 'var(--teal)', height: 8, borderRadius: 6 }} /></div>
            )}</td>
            <td>{g.status === 'open'
              ? <button className="btn ghost" style={{ padding: '3px 9px' }} onClick={async () => { await patch(`/api/goals/${g.id}`, { status: 'met' }); load(); }}>{t('Mark met')}</button>
              : <span className="chip">{g.status}</span>}</td>
          </tr>);
        })}
        {!goals.length && <tr><td colSpan={7} className="muted">{t('No goals yet. A goal names a measure, a baseline and a target so progress is computable.')}</td></tr>}
      </tbody></table>
      {adding && (
        <div style={{ marginTop: 10 }}>
          <label className="f">{t('Goal')}</label><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={t('Walk 30 minutes without stopping')} />
          <div className="row">
            <div style={{ flex: 2 }}><label className="f">{t('Measure')}</label>
              <select className="input" value={f.measure_id} onChange={(e) => setF({ ...f, measure_id: e.target.value })}>
                <option value="">{t('No measure')}</option>{measures.map((m) => <option key={m.id} value={m.id}>{m.code} - {m.name}</option>)}
              </select></div>
            <div style={{ flex: 1 }}><label className="f">{t('Baseline')}</label><input className="input" value={f.baseline} onChange={(e) => setF({ ...f, baseline: e.target.value })} /></div>
            <div style={{ flex: 1 }}><label className="f">{t('Target')}</label><input className="input" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></div>
            <div style={{ flex: 1 }}><label className="f">{t('Due')}</label><input className="input" type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></div>
          </div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={() => setAdding(false)}>{t('Cancel')}</button>
            <button className="btn" onClick={async () => {
              await post(`/api/patients/${patientId}/goals`, {
                title: f.title, measure_id: f.measure_id ? Number(f.measure_id) : null,
                baseline: f.baseline === '' ? null : Number(f.baseline), target: f.target === '' ? null : Number(f.target),
                due_date: f.due_date || null,
              });
              setAdding(false); setF({ title: '', measure_id: '', baseline: '', target: '', due_date: '' }); load();
            }}>{t('Save')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
