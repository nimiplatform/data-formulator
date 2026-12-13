// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { getNimiShell } from '@nimiplatform/app-shell';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { en, zh } from './locales';

// NOTE: locale JSON is ingested into the i18next store once, here, at init().
// Adding keys to a locale file requires a full page reload (not just HMR) for
// the running app to pick them up, since HMR won't re-run this init().
const resources = {
  en: { translation: en },
  zh: { translation: zh },
};

i18n.on('languageChanged', (language) => {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = i18n.resolvedLanguage || language;
  const shell = getNimiShell();
  const slots = shell?.bootstrap.aiSlots;
  if (shell && slots) {
    shell.setDeclaredSlots(slots.map(slot =>
      slot.slotId === 'main' ? { ...slot, label: i18n.t('app.analysisModel') } : slot,
    ));
  }
});

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
    },
  });

export default i18n;
