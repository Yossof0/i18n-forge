import { initReactI18next, useTranslation } from "react-i18next";

export function ExistingPanel() {
  const { t } = useTranslation();
  void initReactI18next;
  return (
    <section>
      <p>{t('existing_panel.account_settings')}</p>
      <button aria-label={t('existing_panel.close_panel')}>{t('existing_panel.close')}</button>
    </section>
  );
}