import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ar from '@/locales/ar.json';
import en from '@/locales/en.json';

export const LANGUAGE_STORAGE_KEY = 'tcs_language';
export type AppLanguage = 'ar' | 'en';

function applyDocumentLanguage(language: AppLanguage) {
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
}

const storedLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY);
const initialLanguage: AppLanguage = storedLanguage === 'en' ? 'en' : 'ar';

applyDocumentLanguage(initialLanguage);

void i18n.use(initReactI18next).init({
  resources: {
    ar: { translation: ar },
    en: { translation: en },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18n.on('languageChanged', (language) => {
  const nextLanguage: AppLanguage = language === 'en' ? 'en' : 'ar';
  localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
  applyDocumentLanguage(nextLanguage);
});

export default i18n;
