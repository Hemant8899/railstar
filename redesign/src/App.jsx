import { useState } from "react";
import {
  ArrowDownUp, ArrowRight, Bell, Bookmark, BusFront, CalendarDays,
  CheckCircle2, ChevronRight, CircleHelp, Clock3, Compass, Menu,
  Search, ShieldCheck, Sparkles, TrainFront, TrainTrack, MapPin,
  Ticket, X
} from "lucide-react";

const navItems = [
  { id: "home", label: "Home", icon: Compass },
  { id: "running", label: "Running status", icon: TrainTrack },
  { id: "pnr", label: "PNR & seats", icon: Ticket },
  { id: "saved", label: "Saved trains", icon: Bookmark },
];

function App() {
  const [active, setActive] = useState("home");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pnr, setPnr] = useState("");
  const [notice, setNotice] = useState("");
  const [trainResult, setTrainResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  const openSection = (id) => {
    setActive(id);
    setNotice("");
    setMobileMenu(false);
  };

  const submitTrain = async (event) => {
    event.preventDefault();
    if (!/^[0-9]{5}$/.test(query.trim())) return setNotice("Enter a valid 5-digit train number.");
    setNotice(""); setTrainResult(null); setLoading(true);
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const date = ["year","month","day"].map(k => parts.find(p=>p.type===k).value).join("-");
    try {
      const response = await fetch("/api/ntes?number="+encodeURIComponent(query.trim())+"&date="+date,{cache:"no-store"});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Train information unavailable.");
      setTrainResult(data);
    } catch (error) { setNotice(error.message); }
    finally { setLoading(false); }
  };

  const submitRoute = (event) => {
    event.preventDefault();
    if (!from.trim() || !to.trim()) return setNotice("Add both your starting and destination stations.");
    setNotice("Your station search is ready. Connect the approved train-search service to show matching trains.");
  };

  const submitPnr = (event) => {
    event.preventDefault();
    if (!/^\d{10}$/.test(pnr)) return setNotice("Please enter a valid 10-digit PNR number.");
    setNotice("PNR lookup UI is ready. No passenger or booking information is being fabricated.");
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={() => openSection("home")} aria-label="Railstar home">
          <span className="brand-mark"><TrainFront size={22} strokeWidth={2.4}/></span>
          <span>railstar<span className="brand-dot">.</span><small>INDIAN RAILWAYS</small></span>
        </a>
        <nav className="desktop-nav" aria-label="Main navigation">
          {navItems.map(({id,label}) => (
            <button key={id} className={active === id ? "nav-link active" : "nav-link"} onClick={() => openSection(id)}>{label}</button>
          ))}
        </nav>
        <div className="top-actions">
          <button className="icon-button help-button" aria-label="Help" onClick={() => setNotice("Railstar is designed to make journey information simple and clear.")}><CircleHelp size={19}/></button>
          <button className="menu-button" aria-label="Open menu" onClick={() => setMobileMenu(!mobileMenu)}>{mobileMenu ? <X/> : <Menu/>}</button>
          <span className="free-pill"><ShieldCheck size={14}/> Always free</span>
        </div>
      </header>

      {mobileMenu && <div className="mobile-nav">{navItems.map(({id,label,icon:Icon}) => <button key={id} onClick={() => openSection(id)}><Icon size={18}/>{label}</button>)}</div>}

      <main>
        {active === "home" && <>
          <section className="hero">
            <div className="hero-copy">
              <div className="eyebrow"><Sparkles size={14}/> A clearer way to travel</div>
              <h1>Every journey,<br/><em>a little clearer.</em></h1>
              <p className="hero-sub">Find your train. Follow your journey. Travel with a little more peace of mind.</p>
              <div className="hero-trust"><span><CheckCircle2 size={15}/> Made for Indian Railways</span><span><CheckCircle2 size={15}/> Simple & free</span></div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="sun-glow"></div>
              <div className="route-orbit orbit-one"></div><div className="route-orbit orbit-two"></div>
              <div className="art-station station-a"><span></span><small>YOUR JOURNEY</small></div>
              <div className="art-station station-b"><span></span><small>YOUR DESTINATION</small></div>
              <div className="train-illustration"><TrainFront size={88} strokeWidth={1.1}/></div>
              <div className="art-caption"><span className="caption-dot"></span> A better journey starts here</div>
            </div>
          </section>

          <section className="search-panel">
            <div className="panel-heading"><div><span className="section-kicker">QUICK SEARCH</span><h2>Where are you headed?</h2></div><span className="secure-note"><ShieldCheck size={15}/> No sign-in needed</span></div>
            <form className="train-search" onSubmit={submitTrain}>
              <label className="search-input-wrap"><Search size={19}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Train name or number" aria-label="Train name or number"/></label>
              <button className="primary-button" type="submit">Find my train <ArrowRight size={17}/></button>
            </form>
            <div className="search-hint">Try a train number, for example <button onClick={() => setQuery("12951")}>12951</button></div>
            <div className="search-divider"><span>OR PLAN BETWEEN STATIONS</span></div>
            <form className="route-search" onSubmit={submitRoute}>
              <label className="route-field"><span>FROM</span><MapPin size={17}/><input value={from} onChange={e => setFrom(e.target.value)} placeholder="Boarding station"/></label>
              <button className="swap-button" type="button" aria-label="Swap stations" onClick={() => {setFrom(to);setTo(from);}}><ArrowDownUp size={17}/></button>
              <label className="route-field"><span>TO</span><MapPin size={17}/><input value={to} onChange={e => setTo(e.target.value)} placeholder="Destination station"/></label>
              <button className="secondary-button" type="submit">Find trains <ChevronRight size={16}/></button>
            </form>
            {loading && <p>Loading train information…</p>}{trainResult && <div className="notice" role="status"><div><strong>{trainResult.TNM || query}</strong><p>{trainResult.CPOS || "Live position unavailable"}</p><small>NTES data. Timetable is not confirmed movement.</small></div></div>}{notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15}/></button></div>}
          </section>

          <section className="feature-section">
            <div className="section-heading"><div><span className="section-kicker">MADE FOR YOUR JOURNEY</span><h2>Everything you need, in one place.</h2></div><p>No clutter. Just the information that matters.</p></div>
            <div className="feature-grid">
              <button className="feature-card feature-dark" onClick={() => openSection("running")}><span className="feature-icon"><TrainTrack size={21}/></span><span className="feature-title">Running status</span><span className="feature-desc">Check reported train movement and journey updates.</span><span className="feature-arrow"><ArrowRight size={18}/></span></button>
              <button className="feature-card" onClick={() => openSection("pnr")}><span className="feature-icon soft-blue"><Ticket size={21}/></span><span className="feature-title">PNR & seat availability</span><span className="feature-desc">A simple place for your reservation enquiry.</span><span className="feature-arrow"><ArrowRight size={18}/></span></button>
              <button className="feature-card" onClick={() => openSection("saved")}><span className="feature-icon soft-green"><Bookmark size={21}/></span><span className="feature-title">Saved trains</span><span className="feature-desc">Keep the journeys you check often close by.</span><span className="feature-arrow"><ArrowRight size={18}/></span></button>
            </div>
          </section>
          <section className="promise-strip"><div className="promise-icon"><ShieldCheck size={22}/></div><div><strong>Clear information. No guesswork.</strong><p>When live updates aren't available, we'll say so clearly. Timetable information will never be presented as live movement.</p></div><span className="promise-tag">OUR PROMISE</span></section>
        </>}

        {active === "running" && <section className="inner-page"><button className="back-link" onClick={() => openSection("home")}>← Back to home</button><span className="section-kicker">TRAIN JOURNEY</span><h1>Running <em>status.</em></h1><p className="page-intro">Look up a train and see the latest status that the available data can confirm.</p><form className="train-search inner-search" onSubmit={submitTrain}><label className="search-input-wrap"><Search size={19}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Train name or number"/></label><button className="primary-button">Check status <ArrowRight size={17}/></button></form>{loading && <p>Loading train information…</p>}{trainResult && <div className="notice" role="status"><div><strong>{trainResult.TNM || query}</strong><p>{trainResult.CPOS || "Live position unavailable"}</p><small>NTES data. Timetable is not confirmed movement.</small></div></div>}{notice && <div className="notice">{notice}</div>}<div className="empty-state"><div className="empty-icon"><TrainTrack size={27}/></div><strong>Your train journey starts here</strong><p>Search a train to view available journey information. Live position will only be shown when confirmed by a live data source.</p></div></section>}

        {active === "pnr" && <section className="inner-page"><button className="back-link" onClick={() => openSection("home")}>← Back to home</button><span className="section-kicker">RESERVATION ENQUIRY</span><h1>PNR & <em>seats.</em></h1><p className="page-intro">A simple place to check your reservation details when authorised data access is available.</p><form className="pnr-form" onSubmit={submitPnr}><label className="field-label">10-digit PNR number<input inputMode="numeric" maxLength={10} value={pnr} onChange={e => setPnr(e.target.value.replace(/\D/g,""))} placeholder="Enter your PNR"/></label><button className="primary-button">Check PNR <ArrowRight size={17}/></button></form>{notice && <div className="notice">{notice}</div>}<div className="privacy-note"><ShieldCheck size={18}/><span>We won't invent reservation results. Booking and payment remain with official railway services.</span></div></section>}

        {active === "saved" && <section className="inner-page"><button className="back-link" onClick={() => openSection("home")}>← Back to home</button><span className="section-kicker">YOUR SHORTLIST</span><h1>Saved <em>trains.</em></h1><p className="page-intro">Keep your frequently checked trains together for an easier next visit.</p><div className="empty-state"><div className="empty-icon"><Bookmark size={27}/></div><strong>No saved trains yet</strong><p>When train search is connected, you can save a train here for quick access.</p><button className="text-button" onClick={() => openSection("home")}>Find a train <ArrowRight size={16}/></button></div></section>}
      </main>

      <footer className="footer"><a className="footer-brand" href="#" onClick={() => openSection("home")}><TrainFront size={18}/> railstar<span>.</span></a><p>A little clarity. Every journey.</p><div className="footer-links"><span>Made for Indian Railways journeys</span><span>Passenger information, made simpler.</span></div><small>Railstar is an independent passenger information project.</small></footer>
      <div className="mobile-bottom-nav">{navItems.map(({id,label,icon:Icon}) => <button key={id} className={active === id ? "selected" : ""} onClick={() => openSection(id)}><Icon size={19}/><span>{label}</span></button>)}</div>
    </div>
  );
}

export default App;