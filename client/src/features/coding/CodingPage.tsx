import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, post } from '../../api';
import { useI18n } from '../../ui/i18n';

const UNIT_RULES = [
  { v: 'eight_minute', label: '8-minute rule (8 min = 1 unit, 23 = 2, 38 = 3)' },
  { v: 'midpoint', label: 'Midpoint rule (1 unit per 15 min, 8+ min left counts)' },
  { v: 'flat', label: 'Flat (1 unit per session)' },
];

export default function CodingPage() {
  const { t } = useI18n();
  const [quality, setQuality] = useState<any>(null);
  const [interventions, setInterventions] = useState<any[]>([]);
  const [payers, setPayers] = useState<any[]>([]);
  const [picks, setPicks] = useState<any[]>([]);
  const [regions, setRegions] = useState<any[]>([]);
  const [region, setRegion] = useState('');
  const [ni, setNi] = useState<any>({ name: '', name_ar: '', category: 'other', default_minutes: '', timed: true });
  const [np, setNp] = useState<any>({ name: '', kind: 'insurer', unit_rule: 'eight_minute' });
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const load = () => {
    api('/api/coding/quality').then(setQuality);
    api('/api/interventions').then((r) => setInterventions(r.interventions));
    api('/api/payers').then((r) => setPayers(r.payers));
    api('/api/coding/picks/regions').then((r) => setRegions(r.regions));
  };
  useEffect(load, []);
  useEffect(() => { api(`/api/coding/picks?region=${region}`).then((r) => setPicks(r.picks)); }, [region]);

  const runImport = async () => {
    const rows = importText.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [code, name, minutes] = l.split(',').map((x) => x?.trim());
      return { code, name, default_minutes: minutes ? Number(minutes) : null };
    });
    try {
      const r = await post('/api/interventions/import', { source: 'cpt', filename: 'pasted.csv', rows });
      setImportMsg(`${r.rows_ok} of ${r.rows_total} rows imported${r.errors?.length ? `, ${r.errors.length} rejected` : ''}.`);
      load();
    } catch (e: any) { setImportMsg(e.message); }
  };

  return (
    <div>
      <h1>{t('nav.coding')}</h1>
      <div className="tagline">Minutes become units by the payer's rule. ICD-10-CM ships with the app; CPT is imported only from codes the clinic owns.</div>

      {quality && <>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginTop: 14 }}>
          {[['Visits without a diagnosis', quality.visits_without_diagnosis],
            ['Visits without interventions', quality.visits_without_interventions],
            ['Notes unsigned over 24h', quality.unsigned_notes_24h],
            ['Visits missing a measure', quality.visits_missing_measures]].map(([l, v]) => (
            <div className="card" key={l as string}><div className="muted small">{l}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{v as any}</div></div>))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
          <div className="card"><h2>{t('Units by payer')}</h2>
            <table className="t"><thead><tr><th>{t('Payer')}</th><th>{t('Rule')}</th><th>{t('Lines')}</th><th>{t('Minutes')}</th><th>{t('Units')}</th></tr></thead><tbody>
              {quality.units_by_payer.map((u: any) => (<tr key={u.payer}><td>{u.payer}</td><td className="small mono">{u.rule}</td><td>{u.lines}</td><td>{u.minutes}</td><td><b>{u.units}</b></td></tr>))}
              {!quality.units_by_payer.length && <tr><td colSpan={5} className="muted">{t('No interventions logged yet.')}</td></tr>}
            </tbody></table></div>
          <div className="card"><h2>{t('Payers')}</h2>
            <table className="t"><tbody>{payers.map((p) => (<tr key={p.id}><td>{p.name}</td><td className="small muted">{p.kind}</td><td className="small mono">{p.unit_rule}</td></tr>))}</tbody></table>
            <div className="row" style={{ marginTop: 10 }}>
              <input className="input" placeholder={t('Payer name')} value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} />
              <select className="input" style={{ width: 260 }} value={np.unit_rule} onChange={(e) => setNp({ ...np, unit_rule: e.target.value })}>{UNIT_RULES.map((r) => <option key={r.v} value={r.v}>{r.label}</option>)}</select>
              <button className="btn" onClick={async () => { await post('/api/payers', np); setNp({ name: '', kind: 'insurer', unit_rule: 'eight_minute' }); load(); }}>{t('Add')}</button>
            </div></div>
        </div>
      </>}

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 14 }}>
        <div className="card"><h2>{t('Intervention catalog')}</h2>
          <table className="t"><thead><tr><th>{t('Name')}</th><th>{t('Arabic')}</th><th>{t('Category')}</th><th>{t('Min')}</th><th>{t('Source')}</th></tr></thead><tbody>
            {interventions.map((i) => (<tr key={i.id}><td>{i.name}{i.code ? <span className="mono small"> · {i.code}</span> : null}</td><td dir="rtl">{i.name_ar ?? '-'}</td><td className="small">{i.category}</td><td>{i.default_minutes ?? '-'}</td><td className="small muted">{i.source}</td></tr>))}
          </tbody></table>
          <div className="row" style={{ marginTop: 10 }}>
            <input className="input" placeholder={t('New intervention')} value={ni.name} onChange={(e) => setNi({ ...ni, name: e.target.value })} />
            <input className="input" dir="rtl" placeholder="بالعربية" value={ni.name_ar} onChange={(e) => setNi({ ...ni, name_ar: e.target.value })} />
            <input className="input" style={{ width: 80 }} placeholder="min" value={ni.default_minutes} onChange={(e) => setNi({ ...ni, default_minutes: e.target.value })} />
            <button className="btn" onClick={async () => { await post('/api/interventions', { ...ni, default_minutes: ni.default_minutes ? Number(ni.default_minutes) : null }); setNi({ name: '', name_ar: '', category: 'other', default_minutes: '', timed: true }); load(); }}>{t('Add')}</button>
          </div></div>

        <div className="card"><h2>{t('Import codes you own')}</h2>
          <p className="muted small">One line per code: <span className="mono">code,name,default minutes</span>. CPT is licensed by the AMA, so nothing is bundled; paste the list your clinic is entitled to use. Every import is recorded as a batch.</p>
          <textarea className="input" rows={5} placeholder="97110,Therapeutic exercise,20&#10;97140,Manual therapy,15" value={importText} onChange={(e) => setImportText(e.target.value)} />
          <div className="row" style={{ marginTop: 8, justifyContent: 'flex-end' }}><button className="btn" onClick={runImport}>{t('Import')}</button></div>
          {importMsg && <div className="alert-banner" style={{ marginTop: 8 }}>{importMsg}</div>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h2>{t('Starter physiotherapy conditions')}</h2>
        <div className="tagline" style={{ marginBottom: 8 }}>{t('A short list per body region, so a new clinic is not coding from an empty box. Every code is a real ICD-10-CM entry.')}</div>
        <div className="row" style={{ marginBottom: 10 }}>
          <select className="input" style={{ width: 200 }} value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">{t('All regions')}</option>{regions.map((r) => <option key={r.region} value={r.region}>{r.region} ({r.n})</option>)}
          </select>
        </div>
        <table className="t"><thead><tr><th>{t('Region')}</th><th>{t('Code')}</th><th>{t('Description')}</th><th>{t('Note')}</th></tr></thead><tbody>
          {picks.map((p) => (<tr key={p.id}><td><span className="chip grey">{p.body_region}</span></td><td className="mono" style={{ fontWeight: 700 }}>{p.code}</td><td>{p.display}</td><td className="small muted">{p.label}</td></tr>))}
        </tbody></table>
      </div>
    </div>
  );
}
