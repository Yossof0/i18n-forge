export function NonTranslatable({ label }: { label: string }) {
  return (
    <div className="card-root" data-testid="card" id="main-card">
      <span>$</span>
      <span>42</span>
      <span>---</span>
      <span>https://example.com</span>
      <p title={label}>Actual heading</p>
      <img src="/logo.png" alt="Company logo" />
    </div>
  );
}