import { useI18n } from '../../ui/i18n';
import { useCallback, useEffect, useState } from 'react';
import { api, post } from '../../api';

export default function FeedbackCard({ patientId, lastEncounterId }: { patientId: number; lastEncounterId?: number }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<any[]>([]);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');
  const load = useCallback(() => api(`/api/patients/${patientId}/feedback`).then((r) => setRows(r.feedback)), [patientId]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="card">
      <h2>{t('Visit feedback')}</h2>
      <div className="row" style={{ marginBottom: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className={`btn ${score === n ? '' : 'ghost'}`} style={{ padding: '4px 12px' }} onClick={() => setScore(n)}>{n}</button>
        ))}
        <input className="input" placeholder={t('What did the patient say?')} value={comment} onChange={(e) => setComment(e.target.value)} />
        <button className="btn" onClick={async () => {
          await post(`/api/patients/${patientId}/feedback`, { score, comment: comment || null, encounter_id: lastEncounterId ?? null });
          setComment(''); load();
        }}>{t('Save')}</button>
      </div>
      <table className="t"><tbody>
        {rows.map((r) => (<tr key={r.id}><td style={{ width: 40 }}><b>{r.score}</b>/5</td><td>{r.comment ?? <span className="muted">-</span>}</td><td className="muted small">{r.encounter_date?.slice(0, 10) ?? r.created_at.slice(0, 10)}</td>
          <td>{r.needs_follow_up ? <span className="chip amber">follow up</span> : null}</td></tr>))}
        {!rows.length && <tr><td className="muted">{t('No feedback recorded.')}</td></tr>}
      </tbody></table>
    </div>
  );
}
