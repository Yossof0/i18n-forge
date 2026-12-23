import { useTranslation } from "react-i18next";

export const ProfileBadge = () => {
  const { t } = useTranslation();
  return (<span title={t('profile_badge.online')}>{t('profile_badge.active')}</span>);
};