import { useI18n } from '../../ui/i18n';
import { useState } from 'react';
import { post } from '../../api';

// Paste a spreadsheet export (CSV or TSV, header row required). Preview writes
// nothing; commit writes the clean rows and records the batch.
export default function ImportPatients({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const runPreview = async () => {
    setBusy(true); setMsg(''); setResult(null);
    try { setPreview(await post('/api/import/patients/preview', { text })); }
    catch (e: any) { setMsg(e.message); setPreview(null); }
    finally { setBusy(false); }
  };
  const runCommit = async () => {
    setBusy(true);
    try {
      const r = await post('/api/import/patients/commit', { text, skip_duplicates: true });
      setResult(r); setPreview(null); onDone();
    } catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="modal-veil" onClick={onClose}><div className="modal" style={{ width: 820 }} onClick={(e) => e.stopPropagation()}>
      <h2>{t('Import patients')}</h2>
      <p className="muted small">{t('Paste the rows from Excel or a CSV, including the header row. Column names are matched automatically: given name, family name, phone, date of birth, sex, national ID, address, alerts. Nothing is written until you confirm.')}</p>
      <textarea className="input" rows={7} placeholder={'First Name,Last Name,Phone,Date of Birth,Sex,National ID\nAhmed,Ali,+201000000099,1985-04-12,male,28504121234567'}
        value={text} onChange={(e) => { setText(e.target.value); setPreview(null); setResult(null); }} />
      {msg && <div className="alert-banner" style={{ marginTop: 8 }}>{msg}</div>}

      {preview && (
        <div style={{ marginTop: 12 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="chip">{preview.ready} ready</span>
            <span className="chip amber">{preview.duplicates} duplicates</span>
            <span className="chip amber">{preview.with_errors} with errors</span>
            <span className="muted small">columns matched: {preview.mapped_fields.join(', ')}</span>
          </div>
          <div style={{ maxHeight: 260, overflow: 'auto' }}>
            <table className="t"><thead><tr><th>{t('Line')}</th><th>{t('Name')}</th><th>{t('Phone')}</th><th>{t('DOB')}</th><th>{t('Check')}</th></tr></thead><tbody>
              {preview.rows.map((r: any) => (<tr key={r.line}>
                <td className="muted">{r.line}</td>
                <td>{r.data.given_name} {r.data.family_name}</td>
                <td>{r.data.phone || '-'}</td>
                <td>{r.data.dob || '-'}</td>
                <td className="small">{r.errors.length ? <span style={{ color: 'var(--danger)' }}>{r.errors.join('; ')}</span>
                  : r.duplicate_of ? <span className="chip amber">duplicate of {r.duplicate_of.mrn}</span>
                  : <span className="chip">ok</span>}</td></tr>))}
            </tbody></table>
          </div>
        </div>
      )}

      {result && (
        <div className="alert-banner" style={{ marginTop: 10, background: 'var(--mint)', color: 'var(--teal-dark)' }}>
          Imported {result.created} of {result.rows_total} rows. {result.rejected ? `${result.rejected} skipped (errors or duplicates).` : ''}
        </div>
      )}

      <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={onClose}>{t('Close')}</button>
        <button className="btn ghost" disabled={busy || !text.trim()} onClick={runPreview}>{t('Preview')}</button>
        <button className="btn" disabled={busy || !preview || preview.ready === 0} onClick={runCommit}>Import {preview ? preview.ready : 0}</button>
      </div>
    </div></div>
  );
}
