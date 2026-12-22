import { categoryIcon, categoryLinks } from '../lib/categoryData.js';
import { CITY_CATEGORIES, cityPagePath } from '../lib/cities.js';

// On a city page (`city` set) the buttons stay in that city, list only the
// categories a city page can show, and hide ones with no listings there.
export default function CategoryNav({ active, customLabel = '', counts = {}, city = null }) {
  const label = (text, key) => (
    <>
      <i className={`fa-solid ${categoryIcon(key)}`} aria-hidden="true" />
      <span>{text}</span>
      {Number.isFinite(counts[key]) ? <small>{counts[key].toLocaleString('en-NG')}</small> : null}
    </>
  );
  const countsLoaded = Object.keys(counts).length > 0;
  const links = city
    ? categoryLinks
      .filter(([, , key]) => key === 'all' || CITY_CATEGORIES.some(item => item.key === key))
      .filter(([, , key]) => key === 'all' || key === active || !countsLoaded || counts[key] > 0)
      .map(([text, , key]) => [text, cityPagePath(city, key), key])
    : categoryLinks;
  return (
    <nav className="category-nav" aria-label="Product categories">
      {customLabel ? (
        <a href={`/products?category=${encodeURIComponent(active)}`} className="active" aria-current="page">
          {label(customLabel, active)}
        </a>
      ) : null}
      {links.map(([text, href, key]) => (
        <a href={href} data-category-nav={key} className={active === key ? 'active' : ''} aria-current={active === key ? 'page' : undefined} key={key}>
          {label(text, key)}
        </a>
      ))}
    </nav>
  );
}
