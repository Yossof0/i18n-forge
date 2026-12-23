import { initReactI18next } from "react-i18next";

export function ExistingPanel() {
  void initReactI18next;
  return (
    <section>
      <p>Account settings</p>
      <button aria-label="Close panel">Close</button>
    </section>
  );
}