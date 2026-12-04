// Starter consent wording. These are plain templates to be reviewed by the clinic (and its
// lawyer) before real use; the README says so. Editing a template creates no change to
// consents already signed, because each request keeps its own copy of the text.
import { db } from './connection.js';

const TEMPLATES = [
  {
    code: 'treatment',
    title_en: 'Consent to physiotherapy assessment and treatment',
    title_ar: 'الموافقة على التقييم والعلاج الطبيعي',
    body_en: [
      'I understand that I will be assessed and treated by a physiotherapist, and that treatment may include manual therapy, exercise, electrotherapy, taping and education.',
      'The therapist has explained the purpose of my assessment, the expected benefits, the common risks (such as temporary soreness, bruising or fatigue) and the alternatives, and I have had the chance to ask questions.',
      'I will tell my therapist about any change in my health, medicines, pregnancy, allergies or pain, and I can pause or stop any treatment at any time.',
      'I understand that I can withdraw this consent at any time by telling the clinic.',
    ].join('\n\n'),
    body_ar: [
      'أفهم أنه سيتم تقييم حالتي وعلاجها بواسطة أخصائي علاج طبيعي، وأن العلاج قد يشمل العلاج اليدوي والتمارين والعلاج الكهربائي والشريط اللاصق والتثقيف الصحي.',
      'وقد شرح لي الأخصائي الغرض من التقييم والفوائد المتوقعة والمخاطر الشائعة (مثل الألم المؤقت أو الكدمات أو الإرهاق) والبدائل المتاحة، وأتيحت لي فرصة طرح الأسئلة.',
      'سأخبر الأخصائي بأي تغيير في حالتي الصحية أو أدويتي أو الحمل أو الحساسية أو الألم، ويحق لي إيقاف أي علاج في أي وقت.',
      'أفهم أنه يمكنني سحب هذه الموافقة في أي وقت بإبلاغ العيادة.',
    ].join('\n\n'),
  },
  {
    code: 'data',
    title_en: 'Consent to store and use my health information',
    title_ar: 'الموافقة على حفظ بياناتي الصحية واستخدامها',
    body_en: [
      'I agree that the clinic may record and keep my health information, including assessments, diagnoses, treatment notes, outcome measures and documents, to provide and manage my care.',
      'My information will be seen only by clinic staff who need it for my care, billing or the running of the clinic. It will not be shared with anyone else without my permission, unless the law requires it.',
      'I can ask to see my record, correct mistakes, or ask for a copy by telling the clinic.',
    ].join('\n\n'),
    body_ar: [
      'أوافق على أن تقوم العيادة بتسجيل بياناتي الصحية وحفظها، بما في ذلك التقييمات والتشخيصات وملاحظات العلاج ومقاييس النتائج والمستندات، لتقديم رعايتي وإدارتها.',
      'لن يطّلع على بياناتي إلا موظفو العيادة الذين يحتاجون إليها لرعايتي أو للفوترة أو لتشغيل العيادة، ولن تتم مشاركتها مع أي جهة أخرى دون إذني إلا إذا اقتضى القانون ذلك.',
      'يحق لي طلب الاطلاع على سجلي أو تصحيح الأخطاء أو الحصول على نسخة بإبلاغ العيادة.',
    ].join('\n\n'),
  },
];

export function seedConsent(clinicId: number) {
  for (const t of TEMPLATES) {
    db.prepare(`INSERT OR IGNORE INTO consent_template (clinic_id, code, title_en, title_ar, body_en, body_ar) VALUES (?,?,?,?,?,?)`)
      .run(clinicId, t.code, t.title_en, t.title_ar, t.body_en, t.body_ar);
  }
}
