import { useI18n } from '../../ui/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, del, patch, post } from '../../api';

interface Props { patientId: number; diagnoses: any[]; visits: any[] }

const TYPES = ['imaging', 'lab', 'referral', 'letter', 'consent', 'report', 'photo', 'insurance', 'invoice', 'other'];

export default function DocumentsCard({ patientId, diagnoses, visits }: Props) {
  const { t } = useI18n();
  const [docs, setDocs] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState<any>({ type: 'referral', title: '', doc_date: '', source: '', link: '' });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => api(`/api/documents?patient_id=${patientId}`).then((r) => setDocs(r.documents)), [patientId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    api(`/api/documents/search?q=${encodeURIComponent(q)}`).then((r) => setHits(r.results)).catch(() => setHits([]));
  }, [q]);

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) { setMsg('Choose a file first.'); return; }
    if (file.size > 20 * 1024 * 1024) { setMsg('That file is larger than 20 MB.'); return; }
    setBusy(true); setMsg('');
    try {
      const content_base64 = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '');
        fr.onerror = () => reject(new Error('Could not read the file'));
        fr.readAsDataURL(file);
      });
      const created = await post('/api/documents', {
        patient_id: patientId,
        type: form.type,
        title: form.title || file.name,
        doc_date: form.doc_date || null,
        source: form.source || null,
        filename: file.name,
        mime_type: file.type || 'application/octet-stream',
        content_base64,
      });
      if (form.link) {
        const [kind, id] = String(form.link).split(':');
        await post(`/api/documents/${created.id}/links`, { target_type: kind, target_id: Number(id) });
      }
      setAdding(false); setForm({ type: 'referral', title: '', doc_date: '', source: '', link: '' });
      if (fileRef.current) fileRef.current.value = '';
      await load();
    } catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="card">
      <div className="spread"><h2>{t('Documents')}</h2><button className="btn ghost" onClick={() => setAdding(!adding)}>{t('Upload document')}</button></div>
      <input className="input" style={{ margin: '8px 0' }} placeholder={t('Search all document text (clinic-wide), e.g. disc bulge')} value={q} onChange={(e) => setQ(e.target.value)} />
      {hits.length > 0 && (
        <div className="card" style={{ background: 'var(--mint)', marginBottom: 10 }}>
          {hits.map((h) => (
            <div key={`${h.id}-${h.page}`} className="small" style={{ marginBottom: 4 }}>
              <Link to={`/patients/${h.patient_id}`}>{h.given_name} {h.family_name}</Link> · {h.title} · page {h.page}
              <div className="muted" dangerouslySetInnerHTML={{ __html: (h.snippet ?? '').replace(/\[/g, '<b>').replace(/\]/g, '</b>') }} />
            </div>
          ))}
        </div>
      )}
      <table className="t"><thead><tr><th>{t('Type')}</th><th>{t('Title')}</th><th>{t('Date')}</th><th>{t('Linked to')}</th><th>{t('Status')}</th><th></th></tr></thead><tbody>
        {docs.map((d) => (
          <tr key={d.id}>
            <td><span className="chip grey">{d.type}</span></td>
            <td><a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer">{d.title}</a>
              <div className="muted small">{d.filename} · {(d.byte_size / 1024).toFixed(0)} KB{d.text_pages ? ` · ${d.text_pages} text page(s)` : ''}</div></td>
            <td className="muted">{d.doc_date ?? '-'}</td>
            <td className="small">{d.linked_diagnoses ? <span className="mono">{d.linked_diagnoses}</span> : null}{d.linked_visits ? ` · ${d.linked_visits} visit(s)` : null}{!d.linked_diagnoses && !d.linked_visits ? <span className="muted">-</span> : null}</td>
            <td><span className={`chip ${d.review_status === 'reviewed' ? '' : 'amber'}`}>{d.review_status}</span></td>
            <td className="row">
              {d.review_status === 'new' && <button className="btn ghost" style={{ padding: '3px 9px' }} onClick={async () => { await patch(`/api/documents/${d.id}`, { review_status: 'reviewed' }); load(); }}>{t('Review')}</button>}
              <button className="btn danger" style={{ padding: '3px 9px' }} onClick={async () => { if (confirm('Remove this document from the record?')) { await del(`/api/documents/${d.id}`); load(); } }}>{t('Remove')}</button>
            </td>
          </tr>
        ))}
        {!docs.length && <tr><td colSpan={6} className="muted">{t('No documents yet. Upload a referral, an imaging report or a consent form.')}</td></tr>}
      </tbody></table>

      {adding && (
        <div className="card" style={{ marginTop: 12, background: '#FAFCFB' }}>
          <div className="row">
            <div style={{ flex: 1 }}><label className="f">{t('File')}</label><input ref={fileRef} type="file" className="input" accept=".pdf,.png,.jpg,.jpeg,.txt,.doc,.docx" /></div>
            <div style={{ width: 150 }}><label className="f">{t('Type')}</label><select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
          </div>
          <div className="row">
            <div style={{ flex: 2 }}><label className="f">{t('Title')}</label><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="MRI lumbar spine - 12 Nov 2026" /></div>
            <div style={{ flex: 1 }}><label className="f">{t('Document date')}</label><input className="input" type="date" value={form.doc_date} onChange={(e) => setForm({ ...form, doc_date: e.target.value })} /></div>
          </div>
          <label className="f">{t('Source (facility or doctor on the document)')}</label>
          <input className="input" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
          <label className="f">{t('Link to a diagnosis or visit (optional)')}</label>
          <select className="input" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })}>
            <option value="">{t('Not linked yet')}</option>
            {diagnoses.map((d) => <option key={d.id} value={`condition:${d.id}`}>{d.code} {d.display}</option>)}
            {visits.map((v) => <option key={v.id} value={`encounter:${v.id}`}>Visit {v.encounter_date.slice(0, 10)}</option>)}
          </select>
          {msg && <div className="alert-banner" style={{ marginTop: 8 }}>{msg}</div>}
          <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={() => setAdding(false)}>{t('Cancel')}</button>
            <button className="btn" disabled={busy} onClick={upload}>{busy ? 'Uploading...' : 'Upload'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
