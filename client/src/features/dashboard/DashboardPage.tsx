import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { useI18n } from '../../ui/i18n';

export default function DashboardPage() {
  const { t } = useI18n();
  const [d, setD] = useState<any>(null);
  useEffect(() => { api('/api/dashboard').then(setD); }, []);
  if (!d) return <div>Loading...</div>;
  const kpis = [['Active patients', d.active_patients], ['Active episodes', d.active_episodes], ['Visits (7 days)', d.visits_this_week], ['Unsigned notes', d.unsigned_notes]];
  return (
    <div>
      <h1>{t('nav.dashboard')}</h1>
      <div className="tagline" style={{ marginBottom: 16 }}>Clinic overview</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {kpis.map(([l, v]) => (<div className="card" key={l as string}><div className="muted small">{l}</div><div style={{ fontSize: 28, fontWeight: 700 }}>{v}</div></div>))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
        <div className="card"><h2>Recent patients</h2>
          <table className="t"><tbody>{d.recent_patients.map((p: any) => (
            <tr key={p.id}><td><Link to={`/patients/${p.id}`}>{p.given_name} {p.family_name}</Link> {p.is_synthetic ? <span className="chip grey">synthetic</span> : null}</td><td className="muted mono">{p.mrn}</td></tr>))}</tbody></table>
        </div>
        <div className="card"><h2>Outcome measures in use</h2>
          <table className="t"><thead><tr><th>Measure</th><th>Readings</th><th>Patients</th></tr></thead><tbody>{d.outcome_coverage.map((o: any) => (
            <tr key={o.code}><td>{o.code}</td><td>{o.readings}</td><td>{o.patients}</td></tr>))}</tbody></table>
        </div>
      </div>
    </div>
  );
}
