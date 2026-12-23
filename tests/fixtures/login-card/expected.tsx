import { useTranslation } from "react-i18next";

export function LoginCard() {
  const { t } = useTranslation();
  return (
    <form>
      <h1>{t('login_card.welcome_back')}</h1>
      <input placeholder={t('login_card.enter_your_email')} />
      <button type="submit">{t('login_card.sign_in')}</button>
    </form>
  );
}