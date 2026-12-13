import BrandLogo from './BrandLogo.jsx';

// The header and footer of the landing page and the About page (styles in landing.css).

const navLinks = [
  ['/?view=shop', 'Marketplace'],
  ['/products', 'Categories'],
  ['/category/dropship', '1688 Sourcing'],
  ['/?view=shop&entry=seller&mode=signup', 'Sell'],
  ['/about', 'About'],
];

const footerLinks = [
  ['/?view=shop', 'Marketplace'],
  ['/products', 'Categories'],
  ['/category/dropship', '1688 Sourcing'],
  ['/about', 'About us'],
  ['/terms', 'Terms'],
  ['/privacy', 'Privacy'],
];

export function LandingNav({ current = '' }) {
  return (
    <header className="bh-nav" aria-label="BUYSELL navigation">
      <a className="bh-brand" href="/" aria-label="BUYSELL Nigeria home">
        <BrandLogo variant="transparent" decorative />
      </a>
      <nav aria-label="Primary navigation">
        {navLinks.map(([href, label]) => (
          <a key={href} href={href} aria-current={href === current ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      <div className="bh-nav-actions">
        <a className="bh-nav-signin" href="/?view=shop&entry=buyer&mode=login">Sign in</a>
        <a className="bh-btn bh-btn--dark" href="/?view=shop">Shop now</a>
      </div>
    </header>
  );
}

export function LandingFooter() {
  return (
    <footer className="bh-footer">
      <div>
        <BrandLogo variant="transparent" className="bh-footer-logo" />
        <p>Shop, sell and source across Nigeria with every payment checked by BUYSELL.</p>
      </div>
      <nav aria-label="Footer navigation">
        {footerLinks.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      </nav>
    </footer>
  );
}
