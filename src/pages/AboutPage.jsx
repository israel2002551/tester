import { useEffect, useRef } from 'react';
import { LandingFooter, LandingNav } from '../components/LandingChrome.jsx';
import { useLiveProductCount } from '../lib/landingData.js';
import { useCountUp, useReveal } from '../lib/reveal.js';
import '../styles/landing.css';
import '../styles/about.css';

const founders = [
  {
    slug: 'omomofe-peace-princess',
    // Files in public/images/team: <file>-480.webp, <file>-<width>.webp and <file>-<width>.jpg.
    photo: { file: 'omomofe-peace-princess', width: 960, height: 1280 },
    name: 'Omomofe Peace Princess',
    badge: 'Founder & CEO',
    role: 'Founder & Chief Executive Officer',
    alt: 'Omomofe Peace Princess, founder and CEO of BUYSELL, in a BUYSELL T-shirt',
    bio: 'Omomofe founded BUYSELL and leads the company as its Chief Executive Officer. She sets where BUYSELL goes next and keeps it true to its first promise: buyers pay BUYSELL, not a stranger, and every payment is checked before an order moves.',
  },
  {
    slug: 'efe-israel',
    photo: { file: 'efe-israel-2', width: 832, height: 1245, credit: 'TIK Media' },
    name: 'Efe Israel',
    badge: 'Co-founder & CTO',
    role: 'Co-founder & Chief Technology Officer',
    alt: 'Efe Israel, co-founder and CTO of BUYSELL, in a BUYSELL T-shirt',
    bio: 'Efe co-founded BUYSELL and leads its technology as Chief Technology Officer. He builds the marketplace itself: the website and app, the checks every payment goes through, chat between buyers and sellers, and search that can find a product from a photo.',
  },
];

const values = [
  ['fa-shield-halved', 'Your money is checked first', 'You pay BUYSELL, not a stranger. An admin confirms every payment before a seller sends your order.'],
  ['fa-comments', 'Sellers you can talk to', 'Chat with sellers in the app before you buy, and read reviews from other buyers.'],
  ['fa-truck-fast', 'Delivery made simple', 'One flat ₦2,500 doorstep fee per order, or free pickup from a verified Safe Hub.'],
  ['fa-store', 'Room for sellers to grow', 'A free store, one dashboard for orders, chats and payouts, and 1688 bulk sourcing when you are ready.'],
];

function FounderCard({ founder, index }) {
  const { file, width, height, credit } = founder.photo;
  const base = `/images/team/${file}`;
  return (
    <article className="ab-founder bh-reveal" style={{ '--bh-delay': `${index * 140}ms` }}>
      <div className="ab-founder-photo">
        <picture>
          <source type="image/webp" srcSet={`${base}-480.webp 480w, ${base}-${width}.webp ${width}w`} sizes="(max-width: 900px) 92vw, 520px" />
          <img src={`${base}-${width}.jpg`} width={width} height={height} alt={founder.alt} loading="lazy" decoding="async" />
        </picture>
        <span className="ab-founder-badge">{founder.badge}</span>
        <div className="ab-founder-caption">
          <h3>{founder.name}</h3>
          <p>{founder.role}</p>
        </div>
      </div>
      <p className="ab-founder-bio">{founder.bio}</p>
      {credit && <p className="ab-founder-credit"><i className="fa-solid fa-camera" aria-hidden="true" /> Photo: {credit}</p>}
    </article>
  );
}

export default function AboutPage() {
  const rootRef = useRef(null);
  const productCount = useLiveProductCount();
  const liveCount = useCountUp(productCount || 0);
  useReveal(rootRef, []);

  useEffect(() => {
    document.body.className = '';
    document.title = 'About BUYSELL Nigeria | Our mission and founders';
  }, []);

  return (
    <main className="bh ab" ref={rootRef}>
      <section className="bh-hero ab-hero" aria-labelledby="ab-hero-title">
        <LandingNav current="/about" />

        <span className="ab-float ab-float--1" aria-hidden="true"><i className="fa-solid fa-circle-check" /> Payment verified</span>
        <span className="ab-float ab-float--2" aria-hidden="true"><i className="fa-solid fa-truck-fast" /> On its way to you</span>
        <span className="ab-float ab-float--3" aria-hidden="true"><i className="fa-solid fa-location-dot" /> Ready at your Safe Hub</span>

        <div className="ab-hero-inner">
          <span className="bh-kicker bh-kicker--light"><i className="fa-solid fa-face-smile" /> About BUYSELL</span>
          <h1 id="ab-hero-title">We built BUYSELL so nobody has to <em>pay and pray</em>.</h1>
          <p className="ab-hero-lede">
            BUYSELL is a Nigerian marketplace that stands between buyers and sellers. You pay BUYSELL, not a stranger.
            Our team checks every payment before an order moves, and your item comes to your door or to a Safe Hub near you.
          </p>
          <ul className="ab-pills" aria-label="BUYSELL at a glance">
            <li>
              <span className="bh-live-dot" aria-hidden="true" />
              {productCount ? <><strong>{liveCount.toLocaleString('en-NG')}</strong>&nbsp;products live now</> : 'Nigeria’s connected marketplace'}
            </li>
            <li><i className="fa-solid fa-shield-halved" /> Every payment checked</li>
            <li><i className="fa-solid fa-truck-fast" /> ₦2,500 flat delivery</li>
            <li><i className="fa-solid fa-location-dot" /> Free Safe Hub pickup</li>
          </ul>
          <div className="ab-hero-actions">
            <a className="bh-btn bh-btn--gold" href="#founders">Meet the founders <i className="fa-solid fa-arrow-down" /></a>
            <a className="bh-btn bh-btn--outline" href="/?view=shop">Shop the marketplace</a>
          </div>
        </div>
      </section>

      <section className="bh-section ab-founders-wrap" id="founders" aria-labelledby="ab-founders-title">
        <div className="bh-head bh-head--center bh-reveal">
          <span className="bh-kicker"><i className="fa-solid fa-user-group" /> Meet the founders</span>
          <h2 id="ab-founders-title">The people behind the <span className="ab-smile">smile</span></h2>
          <p className="ab-head-sub">Two founders, one promise: your money is checked before anything moves.</p>
        </div>
        <div className="ab-founders">
          {founders.map((founder, index) => <FounderCard key={founder.slug} founder={founder} index={index} />)}
        </div>
      </section>

      <section className="bh-section ab-why" aria-labelledby="ab-why-title">
        <figure className="ab-why-media bh-reveal">
          <img src="/images/marketing/buysell-marketplace-real-v1.jpg" alt="A Nigerian market seller at her stall" loading="lazy" decoding="async" />
          <figcaption className="ab-why-chip"><i className="fa-solid fa-shield-halved" /> Every payment checked by BUYSELL</figcaption>
        </figure>
        <div className="ab-why-copy bh-reveal" style={{ '--bh-delay': '120ms' }}>
          <span className="bh-kicker"><i className="fa-solid fa-lightbulb" /> Why BUYSELL</span>
          <h2 id="ab-why-title">Trust should come built in.</h2>
          <p>
            Buying online in Nigeria often means sending money to someone you have never met and hoping the item arrives.
            BUYSELL puts a checkpoint in the middle.
          </p>
          <p>
            You pay into BUYSELL’s account and upload your receipt. Our team confirms the payment before any seller is
            involved, keeps your order moving, and steps in if something goes wrong.
          </p>
          <p>
            Sellers get a free store with one dashboard for products, orders, chats and payouts, and growing shops can
            source stock in bulk from 1688.
          </p>
          <a className="bh-link" href="/?view=shop">See what’s on sale today <i className="fa-solid fa-arrow-right" /></a>
        </div>
      </section>

      <section className="bh-steps-wrap" aria-labelledby="ab-values-title">
        <div className="bh-section">
          <div className="bh-head bh-head--center bh-reveal">
            <span className="bh-kicker bh-kicker--light"><i className="fa-solid fa-hand-holding-heart" /> What we stand for</span>
            <h2 id="ab-values-title">What you can count on</h2>
          </div>
          <ul className="bh-steps ab-values">
            {values.map(([icon, title, text], index) => (
              <li key={title} className="bh-step bh-reveal" style={{ '--bh-delay': `${index * 110}ms` }}>
                <span className="bh-step-icon"><i className={`fa-solid ${icon}`} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bh-final" aria-labelledby="ab-join-title">
        <div className="bh-final-inner bh-reveal">
          <h2 id="ab-join-title">Come shop, sell and grow with us.</h2>
          <p className="ab-join-lede">Questions, ideas or partnership requests? We would love to hear from you.</p>
          <div className="bh-final-actions">
            <a className="bh-btn bh-btn--gold" href="/?view=shop">Shop the marketplace <i className="fa-solid fa-arrow-right" /></a>
            <a className="bh-btn bh-btn--outline" href="/?view=shop&entry=seller&mode=signup">Open a free store</a>
          </div>
          <div className="ab-social" aria-label="Talk to BUYSELL">
            <a href="https://chat.whatsapp.com/LbqLGlmpqwbJqDEmj6FUPW?s=cl&p=a&ilr=1" target="_blank" rel="noopener noreferrer"><i className="fa-brands fa-whatsapp" /> Join our community</a>
            <a href="https://youtube.com/@buysellmarketplacenigeria?si=hz5EL1weqka8ikG1" target="_blank" rel="noopener noreferrer"><i className="fa-brands fa-youtube" /> Watch on YouTube</a>
            <a href="mailto:buysellmarketplacenigeria@gmail.com"><i className="fa-solid fa-envelope" /> buysellmarketplacenigeria@gmail.com</a>
          </div>
        </div>
      </section>

      <LandingFooter />
    </main>
  );
}
