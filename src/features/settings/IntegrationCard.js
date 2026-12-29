import "./IntegrationCard.css";

// One integration as a card: its title, how it stands, and its settings, always shown (no folding).
export default function IntegrationCard({ title, status, children }) {
  return <section className="integration-card">
    <header className="integration-card-head">
      <h3 className="integration-card-title">{title}</h3>
      {status && <span className="integration-card-status" data-tone={status.tone}>{status.text}</span>}
    </header>
    <div className="integration-card-body">{children}</div>
  </section>;
}
