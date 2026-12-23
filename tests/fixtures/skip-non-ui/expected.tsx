import { useTranslation } from "react-i18next";

export function NonTranslatable({ label }: { label: string }) {
  const { t } = useTranslation();
  return (
    <div className="card-root" data-testid="card" id="main-card">
      <span>$</span>
      <span>42</span>
      <span>---</span>
      <span>https://example.com</span>
      <p title={label}>{t('non_translatable.actual_heading')}</p>
      <img src="/logo.png" alt={t('non_translatable.company_logo')} />
    </div>
  );
}