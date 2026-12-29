export default function HomePage() {
  return (
    <main>
      <span className="badge">16 CFR Part 1110 • Importer-Owned Data Prep</span>
      <h1>CPSC eFiling &amp; TIC Prep Workspace</h1>
      <p>
        Starter scaffold ready for local verification. This workspace prepares draft product
        certificate records and 5-year retention metadata for importer review only.
      </p>

      <section className="card" aria-labelledby="boundaries-heading">
        <h2 id="boundaries-heading">Enforced Boundaries</h2>
        <ul>
          <li>Draft certification defaults are locked to uncertified until importer sign-off.</li>
          <li>Importer-owned data preparation and 5-year recordkeeping workspace only.</li>
          <li>
            Licensed customs brokers handle entry filing, classification, and identity filings.
          </li>
        </ul>
      </section>
    </main>
  );
}
