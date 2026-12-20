export default function Missing() {
  return (
    <main className="section missing">
      <a href="/" className="missing-brand">
        <img
          src="/logo.webp"
          alt="The Legacy Esports"
          width={1024}
          height={967}
          className="brand-showcase"
        />
      </a>
      <h1>Page unavailable</h1>
      <p>This page doesn’t exist or has moved.</p>
      <a className="btn" href="/">
        Return home
      </a>
    </main>
  );
}
