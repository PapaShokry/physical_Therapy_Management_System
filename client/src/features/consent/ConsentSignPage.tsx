import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';

// Public page the patient opens from the QR code. No login, no clinical data.
export default function ConsentSignPage() {
  const { token } = useParams();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('self');
  const [agree, setAgree] = useState(false);
  const [done, setDone] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  useEffect(() => {
    fetch(`/api/public/consent/${token}`).then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error); setD(b); }).catch((e) => setErr(e.message));
  }, [token]);

  const pos = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e: React.PointerEvent) => { drawing.current = true; const c = canvas.current!.getContext('2d')!; c.beginPath(); c.moveTo(...(pos(e) as [number, number])); canvas.current!.setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (!drawing.current) return; const c = canvas.current!.getContext('2d')!; c.lineWidth = 2; c.lineCap = 'round'; c.strokeStyle = '#0B2B26'; c.lineTo(...(pos(e) as [number, number])); c.stroke(); setDrawn(true); };
  const up = () => { drawing.current = false; };
  const clear = () => { const c = canvas.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setDrawn(false); };

  const submit = async () => {
    setErr('');
    const r = await fetch(`/api/public/consent/${token}/sign`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signer_name: name, signer_relation: relation, agree, signature_png: drawn ? canvas.current!.toDataURL('image/png') : undefined }),
    });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(b.error ?? 'Could not save');
    setDone(true);
  };

  const ar = d?.language === 'ar';
  const L = ar
    ? { hi: 'مرحبًا', name: 'اكتب اسمك الكامل', agree: 'قرأتُ النص أعلاه وأوافق عليه', rel: 'أنا أوقّع بصفتي', self: 'المريض نفسه', parent: 'أحد الوالدين', guardian: 'الوصي القانوني', sig: 'التوقيع (اختياري)', clear: 'مسح', sign: 'توقيع', thanks: 'شكرًا. تم حفظ موافقتك.', used: 'تم توقيع هذا النموذج' }
    : { hi: 'Hello', name: 'Type your full name', agree: 'I have read the text above and I agree', rel: 'I am signing as', self: 'The patient', parent: 'A parent', guardian: 'A legal guardian', sig: 'Signature (optional)', clear: 'Clear', sign: 'Sign', thanks: 'Thank you. Your consent is saved.', used: 'This form is already signed' };
  const wrap: React.CSSProperties = { maxWidth: 560, margin: '0 auto', padding: 20, direction: ar ? 'rtl' : 'ltr', fontFamily: 'system-ui, sans-serif' };

  if (err && !d) return <div style={wrap}><h2>This link is not valid</h2><p>It may have expired, been cancelled, or already been used. Please ask the clinic for a new one.</p></div>;
  if (!d) return <div style={wrap}>...</div>;
  if (done) return <div style={wrap}><h2>{L.thanks}</h2></div>;
  if (d.status !== 'pending') return <div style={wrap}><h2>{d.status === 'signed' ? L.used : 'This link is no longer active'}</h2></div>;
  return (
    <div style={wrap}>
      <div style={{ color: '#0E9F8A', fontWeight: 700 }}>{d.clinic}</div>
      <p>{L.hi} {d.patient_first_name}</p>
      <h2>{d.title}</h2>
      <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, background: '#F4F8F7', padding: 14, borderRadius: 10 }}>{d.body}</div>
      <label style={{ display: 'block', marginTop: 14 }}>{L.name}<input style={{ display: 'block', width: '100%', padding: 10, fontSize: 16, marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label style={{ display: 'block', marginTop: 10 }}>{L.rel}
        <select style={{ display: 'block', width: '100%', padding: 10, fontSize: 16, marginTop: 4 }} value={relation} onChange={(e) => setRelation(e.target.value)}>
          <option value="self">{L.self}</option><option value="parent">{L.parent}</option><option value="guardian">{L.guardian}</option></select></label>
      <div style={{ marginTop: 10 }}>{L.sig}</div>
      <canvas ref={canvas} width={520} height={140} style={{ width: '100%', border: '1px solid #C9D4D1', borderRadius: 8, touchAction: 'none', background: '#fff' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      <button style={{ marginTop: 4 }} onClick={clear}>{L.clear}</button>
      <label style={{ display: 'block', marginTop: 12 }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> {L.agree}</label>
      {err && <div style={{ color: '#B3261E', marginTop: 8 }}>{err}</div>}
      <button disabled={!agree || name.trim().length < 3} onClick={submit}
        style={{ marginTop: 14, width: '100%', padding: 14, fontSize: 17, background: '#0E9F8A', color: '#fff', border: 0, borderRadius: 10, opacity: !agree || name.trim().length < 3 ? 0.5 : 1 }}>{L.sign}</button>
    </div>
  );
}
