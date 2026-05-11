// Footer back-link to dev48v.infy.uk + source link. Same pattern as
// Day 30 — applies the day's accent (cyan) via .footer CSS.
export const Footer = () => (
  <footer className="footer">
    <a href="https://dev48v.infy.uk" target="_blank" rel="noreferrer noopener">
      ← Back to dev48v.infy.uk
    </a>
    <span className="footer-sep">·</span>
    <a
      href="https://github.com/dev48v/postgresql-from-zero"
      target="_blank"
      rel="noreferrer noopener"
    >
      View source
    </a>
    <span className="footer-sep">·</span>
    <a href="https://earthquake.usgs.gov" target="_blank" rel="noreferrer noopener">
      Data: USGS
    </a>
  </footer>
);
