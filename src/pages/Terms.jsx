/**
 * Terms and Privacy, in one document.
 *
 * Every disclosure in every MovEazy app lives here and nowhere else: screens
 * carry no "shared with / not shared with" notes. When a feature starts using
 * data in a new way, change this page in the same release, and only say what
 * the product really does.
 *
 * /terms shows the Terms first, /privacy the Privacy Policy first; both hold
 * the whole document. (Each part is one outer <section>: the pre-drawn copy,
 * scripts/prerender.mjs, keeps the first two.)
 */
import { useEffect } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";
import PremiumPageBackdrop from "../components/ui/PremiumPageBackdrop";
import { useSitePublicSettings } from "../hooks/useSitePublicSettings";
import { useLandingSettings } from "../lib/landingSettings";
import { BUSINESS } from "../lib/business";
import { CITIES } from "../lib/cities";

const A = "text-red-500 hover:underline";
const UPDATED = "28 December 2026";
const CITY_LIST = CITIES.map((c) => c.label).join(", ").replace(/, ([^,]*)$/, " and $1");

const S = ({ id, title, children }) => (
  <section id={id} className="scroll-mt-24">
    <h3 className="text-lg font-bold text-gray-900 mt-8 mb-3">{title}</h3>
    <div className="space-y-3">{children}</div>
  </section>
);
const L = ({ children }) => <ul className="list-disc pl-5 space-y-1.5">{children}</ul>;
const B = ({ children }) => <strong className="text-gray-900">{children}</strong>;

function TermsPart({ price, propertyShare }) {
  return (
    <section id="terms" className="scroll-mt-24">
      <h2 className="text-2xl font-extrabold text-gray-900 mt-10">Terms of Service</h2>

      <S title="1. Agreeing to these terms">
        <p>
          These terms are between you and {BUSINESS.name}, {BUSINESS.address} (&ldquo;MovEazy&rdquo;, &ldquo;we&rdquo;). They cover
          moveazy.co.in and all our apps: for tenants, partner brokers, owners, societies and rent agreement shops. By signing in,
          giving us your number or using any of them, you agree to these terms and to the Privacy Policy on this page. If you
          don&apos;t agree, please don&apos;t use MovEazy.
        </p>
        <p>You must be 18 or older.</p>
      </S>

      <S title="2. What MovEazy does">
        <p>
          MovEazy helps people find and rent homes in {CITY_LIST}. We list flats from owners, brokers and societies, match them to what
          tenants look for, arrange visits, and help with rent agreements. We are a go-between. The rental itself is between the tenant
          and the owner, and we are not a party to it.
        </p>
      </S>

      <S title="3. Your account">
        <L>
          <li>Give your real name, number and details, and keep them up to date.</li>
          <li>Your account is yours alone. Don&apos;t let others use it, and tell us if you think someone has.</li>
          <li>We may pause or close an account that breaks these terms, misleads people or misuses anyone&apos;s details.</li>
        </L>
      </S>

      <S title="4. Listings, and what we check">
        <p>
          We call owners and brokers to check that a flat is available. We can&apos;t check every flat, and we don&apos;t check
          ownership papers. A flat may be rented out, or its details may change, before the listing is updated.
        </p>
        <p>
          <B>Before you pay anyone or sign anything,</B> visit the flat, and check the owner&apos;s identity, the ownership papers and
          the agreement yourself. &ldquo;Verified&rdquo; on MovEazy means only the check described here.
        </p>
      </S>

      <S id="fees" title="5. What tenants pay">
        <p>
          When you rent a flat through MovEazy, one month&apos;s rent is charged as a service fee. Rent, deposit and maintenance are
          separate, and are agreed with the owner.
        </p>
      </S>

      <S title="6. Visits">
        <p>
          Visits are arranged with a partner broker, the owner, a caretaker or our team. Please come on time, or tell us if you
          can&apos;t. Take the usual care for your own safety when you visit a home.
        </p>
      </S>

      <S title="7. Partner brokers">
        <L>
          <li>List only flats you are allowed to offer, with true photos, rent and details. Mark them rented as soon as they are.</li>
          <li>Have permission for every number and detail you add: the owner&apos;s, a caretaker&apos;s, a guard&apos;s or a client&apos;s.</li>
          <li>Use a tenant&apos;s or another broker&apos;s details only to help with that home. Never sell them or pass them on.</li>
          <li>The share of the brokerage for each flat is the one shown in the app when the deal is made.</li>
          <li>A partner can ask for 10 free MovEazy leads once. We choose which leads are given, and don&apos;t promise that they will close.</li>
        </L>
      </S>

      <S id="refunds" title="8. MovEazy Partners Premium">
        <p>
          Premium for partner brokers is currently {price} a month. It opens MovEazy&apos;s own inventory, and requests for more MovEazy
          leads within the limits shown in the app. The share of the brokerage a partner keeps on MovEazy-posted properties is the one
          shown in the app when the deal is made (currently {propertyShare}%).
        </p>
        <p>
          Premium leads cost nothing upfront. When a deal with one closes, the partner pays MovEazy 30% of one month&apos;s rent if they
          dealt with the owner directly, or 20% if other brokers were involved.
        </p>
        <p>
          <B>Refunds.</B> If you find Premium isn&apos;t useful, tell us on WhatsApp or by email during that month. We end your Premium
          and refund that month&apos;s fee in full. Payments are covered by our{" "}
          <Link to="/refund-policy" className={A}>Refunds &amp; Cancellation</Link> and{" "}
          <Link to="/delivery-policy" className={A}>Service Delivery</Link> pages.
        </p>
      </S>

      <S title="9. Owners and societies">
        <L>
          <li>List only homes you own or are allowed to rent out, and keep their status up to date.</li>
          <li>By listing a home you allow us to show it on MovEazy, share it with partner brokers and tenants, and use its photos and videos to advertise it.</li>
          <li>A society&apos;s share of the brokerage, and how its members split it, is the one shown in the society app when a deal closes.</li>
        </L>
      </S>

      <S id="rent-agreements" title="10. Rent agreements">
        <p>
          Local agreement shops use MovEazy to make rent agreements. The shop enters the details that the owner, tenant or broker gives
          it, and must have their permission. MovEazy provides the tool. We are not a party to the agreement, we don&apos;t give legal
          advice, and we don&apos;t check the details, the wording, the stamp duty or the registration.
        </p>
        <p>
          Read the agreement fully before you sign it. If something is wrong, ask the shop to correct it. The same link then shows the
          corrected agreement with its date.
        </p>
        <p>
          <B>Your link.</B> Each person on an agreement gets their own link. Anyone who has that link can open and download the
          agreement without signing in, so share it only with people you trust. The Aadhaar number is hidden there except for its last
          four digits.
        </p>
        <p>
          An agreement requested online costs the price shown when you ask for it. The owner and tenant can sign it online, and we
          record the signature with the account, time and internet address used.
        </p>
      </S>

      <S title="11. Rewards and referrals">
        <p>Rewards, commissions and referral amounts are the ones shown in the app when you earn them. We may refuse one that was earned by misuse.</p>
      </S>

      <S title="12. Using MovEazy fairly">
        <L>
          <li>No false listings, false identities or misleading photos.</li>
          <li>No copying of listings, photos or contact details in bulk, by hand or with software.</li>
          <li>No spam or harassment.</li>
          <li>Our name, logo, design and software belong to MovEazy. Photos and details you add stay yours, and you allow us to use them to run the service.</li>
        </L>
      </S>

      <S title="13. Our responsibility">
        <p>
          We work to keep MovEazy correct and running, but can&apos;t promise that it will be free of mistakes or breaks. We are not
          responsible for what an owner, broker, tenant, society or shop does, or for a loss that comes from their promises. Nothing
          here takes away a right the law gives you as a consumer.
        </p>
      </S>

      <S title="14. Changes and law">
        <p>
          We may change these terms or the Privacy Policy. The date at the top shows the latest version, and using MovEazy after a
          change means you accept it. Indian law applies, and the courts in Bengaluru decide disputes.
        </p>
      </S>
    </section>
  );
}

function PrivacyPart() {
  return (
    <section id="privacy" className="scroll-mt-24">
      <h2 className="text-2xl font-extrabold text-gray-900 mt-10">Privacy Policy</h2>
      <p className="mt-3">What we collect, why, who sees it and what you can ask for. It covers all MovEazy websites and apps.</p>

      <S title="1. What we collect">
        <L>
          <li><B>Your account:</B> name, email and photo from Google sign-in, and the mobile number you give us.</li>
          <li><B>What you look for:</B> city, areas, budget, home type, move-in date, who will live there, and the flats you open, like, turn down or visit.</li>
          <li><B>Tenant profile, if you fill it in:</B> current and past company, college, graduation year, LinkedIn link, marital status and how long you have lived in the city.</li>
          <li><B>Flats you list:</B> address, map location, photos, videos, rent, and the contacts you add for the owner, caretaker, guard or another broker.</li>
          <li><B>Owners:</B> your properties, tenants, rent records, service requests and the documents you upload.</li>
          <li><B>Societies:</B> the society&apos;s address, flats, members, contacts and the UPI ID for paying your share.</li>
          <li><B>Rent agreements:</B> see section 5 of this policy.</li>
          <li><B>Location:</B> your city, guessed from your internet address, and your exact location only when you allow it on your phone.</li>
          <li><B>Payments:</B> amount, date, status and the UPI reference (UTR). Your card and bank details are handled by Razorpay or your UPI app, and we don&apos;t store them.</li>
          <li><B>Use of the apps:</B> pages opened, buttons tapped, QR codes scanned, the link or ad you came from, your device type and errors.</li>
          <li><B>Contact with us:</B> your messages, call notes, visit feedback and follow-ups.</li>
        </L>
        <p>Some of this can come from someone else: a broker, owner, society, agreement shop, or a person who refers you.</p>
      </S>

      <S title="2. Why we use it">
        <L>
          <li>To find flats that fit you, and tenants who fit a flat. Matching is partly automatic.</li>
          <li>To arrange visits, calls, agreements, home services and payments.</li>
          <li>To call, WhatsApp, email or notify you about your search, your flats and your account.</li>
          <li>To work out brokerage, rewards and referral amounts.</li>
          <li>To stop misuse, fix problems and improve MovEazy.</li>
          <li>To measure our ads and show them to people who may need a home.</li>
          <li>To keep the records the law asks for.</li>
        </L>
      </S>

      <S id="who-sees" title="3. Who sees it">
        <p><B>Tenants</B></p>
        <L>
          <li>We share your name, number and what you are looking for with MovEazy partner brokers who can help you find a flat, even before you choose a flat.</li>
          <li>Partners on Premium pay us for their plan, and pay us a share when a deal with a lead closes.</li>
          <li>If you like a flat on a broker&apos;s page or in a list a broker sent you, that broker sees your name, number and choices.</li>
          <li>An owner can see who is interested in their home and how the visit went, with your tenant profile if you filled it in.</li>
        </L>
        <p><B>Partner brokers</B></p>
        <L>
          <li>Your name, agency, number, photo and live flats show on your public page and QR poster.</li>
          <li>A flat you share with all partners, or with a group, is seen by them with the share of the brokerage you offer. A flat you don&apos;t share is not shown to other partners, but it can still be live on moveazy.co.in.</li>
          <li>Partners you share a flat with can get your name, agency and number for it.</li>
          <li>The owner&apos;s contact and other private contacts you save for a flat are seen by you and MovEazy.</li>
          <li>A flat&apos;s exact location goes to a client when you share it.</li>
        </L>
        <p><B>Owners and societies</B></p>
        <L>
          <li>Your home&apos;s photos, rent, area and details are public. Its full address is for people arranging or making a visit.</li>
          <li>Your number is not printed on the listing. MovEazy and the partner handling your home use it to arrange visits. A number you add for visits is shown to tenants who come to see the home, and a number you put on a To-Let poster is public.</li>
          <li>Documents and tenant notes you save are seen by you and MovEazy.</li>
          <li>A society&apos;s contacts are seen by MovEazy and the person who saved them.</li>
        </L>
        <p>
          <B>MovEazy&apos;s team</B> sees what it needs to help you. An authorised person can open your account as you see it, to solve a
          problem, and this is recorded.
        </p>
        <p>
          <B>Companies that work for us:</B> Supabase (database and files), Vercel (website), Google (sign-in and maps), OpenStreetMap
          services (maps and address search), Razorpay (payments), WhatsApp (messages) and Meta (ads). Some of them keep data outside
          India. We also share data when the law or a court asks for it.
        </p>
      </S>

      <S title="4. Live location during a visit">
        <p>
          When a partner is meeting you for a visit and you tap &ldquo;I am coming&rdquo;, you and that partner see each other&apos;s
          location on a map. It works only while the page is open, and ends when the visit is done or after three hours. Both locations
          are erased when the visit is marked done. You can say no when your phone asks, or stop sharing at any time.
        </p>
      </S>

      <S id="privacy-rent-agreements" title="5. Rent agreements">
        <p>
          When a shop makes a rent agreement on MovEazy, or you ask for one online, we save what is entered: the names, ages, addresses,
          mobile numbers and emails of the owner, tenant and broker, the tenant&apos;s Aadhaar number, and the flat&apos;s address, rent,
          deposit and terms.
        </p>
        <p><B>Why.</B> It is the shop&apos;s record of the agreements made through it. We save which shop made which agreement, so that:</p>
        <L>
          <li>the shop can find, correct and print its agreements, with older versions kept;</li>
          <li>the shop knows when an agreement is due for renewal, and can renew it without typing everything again;</li>
          <li>the owner, tenant and broker can see their agreement in their MovEazy app.</li>
        </L>
        <p><B>Who sees it.</B> The shop that made it, the people on it, anyone with its link, and authorised MovEazy staff.</p>
        <p>
          <B>Aadhaar.</B> Giving the number is optional. It is used only to print it on the agreement and its renewals. The link, the
          copy downloaded from it and the apps show just the last four digits. The full number is seen by the shop, which prints it,
          and by authorised MovEazy staff.
        </p>
      </S>

      <S title="6. Ads, cookies and storage on your device">
        <p>
          We keep your sign-in, city, choices and unfinished forms on your device. Our public pages use the Meta Pixel, which sets
          cookies and tells Meta (Facebook and Instagram) which pages you opened, and actions such as booking a visit. When you give us
          your number or email there, it can be sent to Meta in scrambled (hashed) form to measure ads. The pixel is not used in the
          partner app or on rent agreement pages. You can block it in your browser, and MovEazy still works.
        </p>
      </S>

      <S title="7. How long we keep it">
        <p>
          We keep your data while your account is in use and for as long as we need it for the reasons above. You can ask us to delete
          it at any time. We may keep what the law requires, or what is needed for a payment, an agreement or a dispute.
        </p>
      </S>

      <S title="8. How we protect it">
        <p>
          Data travels encrypted. What staff and partners can open depends on their role. In the partner app and our team&apos;s tools,
          most phone numbers are hidden until someone has a reason to use them, and opening one is recorded. No system is perfectly
          safe. If a breach affects you, we will tell you and the authorities as the law requires.
        </p>
      </S>

      <S title="9. Your choices and rights">
        <L>
          <li>Ask to see the data we hold about you, to correct it, or to delete it.</li>
          <li>Take back your permission, or ask us to stop calls and messages. We may then not be able to help with your search.</li>
          <li>Name someone to use these rights for you if you die or can&apos;t act.</li>
          <li>Complain to us first, and then to the Data Protection Board of India.</li>
        </L>
        <p>MovEazy is not for anyone under 18. An owner, tenant or shop may list a child as someone living in a home.</p>
      </S>
    </section>
  );
}

export default function Terms({ first = "terms" }) {
  const { sitePublic } = useSitePublicSettings();
  const program = useLandingSettings();
  const price = `₹${Number(program.premiumPrice).toLocaleString("en-IN")}`;
  // Links like /terms#refunds arrive before the page has rendered, so the
  // browser's own jump to the anchor misses; do it once the section exists,
  // after the app's scroll-to-top on navigation has run.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return undefined;
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 250);
    return () => clearTimeout(t);
  }, []);

  const terms = <TermsPart key="terms" price={price} propertyShare={program.propertyShare} />;
  const privacy = <PrivacyPart key="privacy" />;
  return (
    <div className="relative min-h-screen overflow-x-hidden antialiased bg-gradient-to-b from-stone-50 via-white to-rose-50/30">
      <PremiumPageBackdrop variant="marketing" overlayOnly />
      <Navbar variant="marketing" />
      <main className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="rounded-2xl border border-stone-200/70 bg-white/92 p-6 shadow-xl backdrop-blur-md ring-1 ring-stone-900/[0.04] md:p-10">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mb-2 text-stone-900">Terms &amp; Privacy</h1>
          <p className="text-slate-500 text-sm font-medium">Last updated: {UPDATED}</p>
          <nav className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold" aria-label="On this page">
            <a href="#terms" className={A}>Terms of Service</a>
            <a href="#privacy" className={A}>Privacy Policy</a>
            <a href="#contact" className={A}>Contact</a>
          </nav>
          <div className="max-w-none text-[15px] leading-relaxed text-gray-600">
            {first === "privacy" ? [privacy, terms] : [terms, privacy]}
            <section id="contact" className="scroll-mt-24">
              <h2 className="text-2xl font-extrabold text-gray-900 mt-10">Questions and complaints</h2>
              <p className="mt-3">
                Write to the Grievance Officer, {BUSINESS.name}, {BUSINESS.address}, at{" "}
                <a href={`mailto:${sitePublic.privacyEmail}`} className={A}>{sitePublic.privacyEmail}</a>, or call or WhatsApp{" "}
                <a href={sitePublic.legalPhoneTel} className={A}>{sitePublic.legalPhoneDisplay}</a> ({BUSINESS.hours}). Tell us your
                registered mobile number and what you need. We reply within 30 days.
              </p>
            </section>
          </div>
        </div>
      </main>
      <div className="relative z-10">
        <Footer />
      </div>
    </div>
  );
}
