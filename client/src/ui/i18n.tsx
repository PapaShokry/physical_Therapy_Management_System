// Two languages from day one: English for staff, Arabic for patient-facing output.
// Every visible string goes through t() so a new language is a dictionary, not a
// rewrite. The direction switch drives logical CSS, so the layout mirrors itself.
import { PHRASES_AR } from './phrases-ar';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ar';

const DICT: Record<string, { en: string; ar: string }> = {
  'nav.dashboard': { en: 'Dashboard', ar: 'لوحة التحكم' },
  'nav.schedule': { en: 'Schedule', ar: 'المواعيد' },
  'nav.money': { en: 'Money', ar: 'المحاسبة' },
  'nav.reports': { en: 'Reports', ar: 'التقارير' },
  'nav.patients': { en: 'Patients', ar: 'المرضى' },
  'nav.codes': { en: 'Codes', ar: 'الأكواد' },
  'nav.coding': { en: 'Coding', ar: 'الترميز' },
  'nav.exercises': { en: 'Exercises', ar: 'التمارين' },
  'nav.outcomes': { en: 'Outcomes', ar: 'النتائج' },
  'nav.signOut': { en: 'Sign out', ar: 'خروج' },
  'common.save': { en: 'Save', ar: 'حفظ' },
  'common.cancel': { en: 'Cancel', ar: 'إلغاء' },
  'common.remove': { en: 'Remove', ar: 'حذف' },
  'common.add': { en: 'Add', ar: 'إضافة' },
  'common.search': { en: 'Search', ar: 'بحث' },
  'common.loading': { en: 'Loading...', ar: 'جارٍ التحميل...' },
  'patient.diagnoses': { en: 'Diagnoses (ICD-10-CM)', ar: 'التشخيصات (ICD-10-CM)' },
  'patient.addDiagnosis': { en: 'Add diagnosis', ar: 'إضافة تشخيص' },
  'patient.documents': { en: 'Documents', ar: 'المستندات' },
  'patient.goals': { en: 'Goals', ar: 'الأهداف' },
  'patient.visits': { en: 'Visits', ar: 'الزيارات' },
  'patient.outcomes': { en: 'Outcomes over time', ar: 'النتائج عبر الوقت' },
  'patient.feedback': { en: 'Visit feedback', ar: 'تقييم الزيارة' },
  'ex.printPatient': { en: 'Print for patient', ar: 'طباعة للمريض' },
  'ex.howTo': { en: 'How to do it', ar: 'طريقة التمرين' },
  'ex.dose': { en: 'Dose', ar: 'الجرعة' },
  'ex.equipment': { en: 'You need', ar: 'تحتاج' },
  'ex.precautions': { en: 'Stop and tell your therapist if', ar: 'توقف وأخبر المعالج إذا' },
};

interface Ctx { lang: Lang; dir: 'ltr' | 'rtl'; setLang: (l: Lang) => void; t: (key: string) => string; }
const I18nContext = createContext<Ctx>({ lang: 'en', dir: 'ltr', setLang: () => {}, t: (k) => k });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('pf_lang') as Lang) ?? 'en');
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    localStorage.setItem('pf_lang', lang);
  }, [lang, dir]);
  const value = useMemo<Ctx>(() => ({
    lang, dir, setLang: setLangState,
    t: (key) => DICT[key]?.[lang] ?? (lang === 'ar' ? PHRASES_AR[key] : undefined) ?? key,
  }), [lang, dir]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
