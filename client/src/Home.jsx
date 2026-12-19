import { useState } from "react";

const Highlights = () => (
  <div className="highlights" aria-label="How Garam Adda helps">
    <div className="highlight"><span className="highlight-icon">01</span><span><b>One shared room</b><small>Everyone orders together, wherever they are.</small></span></div>
    <div className="highlight"><span className="highlight-icon">02</span><span><b>Live order updates</b><small>See the group order build as it happens.</small></span></div>
    <div className="highlight"><span className="highlight-icon">03</span><span><b>A clearer split</b><small>Know what you owe before you pay.</small></span></div>
  </div>
);

export default function Home({ open }) {
  const [mode, setMode] = useState("create");
  const [form, setForm] = useState({ name: "", vendor: "", durationSeconds: 60 });
  const [join, setJoin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, durationSeconds: Number(form.durationSeconds) }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Couldn’t create the room. Check the server terminal.");
      const { roomCode } = result;
      localStorage.setItem(`host:${roomCode}`, "1");
      open(roomCode);
    } catch (err) {
      setError(err.message || "Can’t reach the server. Please try again.");
      setBusy(false);
    }
  }

  async function joinRoom(e) {
    e.preventDefault();
    setError("");
    const code = join.trim().toUpperCase();
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
      if (res.ok) open(code);
      else {
        const result = await res.json().catch(() => ({}));
        setError(result.error || (res.status === 404 ? "No room has that code. Check it and try again." : "Server error. Please try again."));
      }
    } catch {
      setError("Can’t reach the server. Please try again.");
    }
  }

  return (
    <section className="landing">
      <div className="landing-copy">
        <div className="eyebrow"><span className="eyebrow-dot" /> GOOD FOOD, BETTER TOGETHER</div>
        <h1>Group orders,<br /><em>without the</em><br />group chat chaos.</h1>
        <p className="landing-intro">Bring everyone’s cravings into one place. Order together, track it live, and split the bill with less back and forth.</p>
        <Highlights />
        <p className="social-proof"><span className="avatar-stack" aria-hidden="true"><i>R</i><i>A</i><i>M</i></span><span>Made for the “what are we ordering?” moment.</span></p>
      </div>

      <div className="order-panel">
        <div className="panel-kicker"><span>YOUR NEXT GROUP ORDER</span><span className="live-indicator"><i /> EASY TO START</span></div>
        <h2>Let’s get everyone fed.</h2>
        <p className="panel-intro">Start a room for your group, or jump into one that’s already open.</p>
        <div className="mode-tabs" role="tablist" aria-label="Choose an action">
          <button type="button" role="tab" aria-selected={mode === "create"} onClick={() => { setMode("create"); setError(""); }}>Start a room</button>
          <button type="button" role="tab" aria-selected={mode === "join"} onClick={() => { setMode("join"); setError(""); }}>Join with a code</button>
        </div>

        {mode === "create" ? (
          <form className="action-form" onSubmit={create}>
            <label>Give your room a name<input required maxLength={40} value={form.name} onChange={update("name")} placeholder="Friday chai gang" /></label>
            <label>Where are you ordering from?<input required maxLength={60} value={form.vendor} onChange={update("vendor")} placeholder="Corner café or food truck" /></label>
            <label>Keep orders open for
              <select value={form.durationSeconds} onChange={update("durationSeconds")}>
                {[[10, "10 seconds"], [60, "1 minute"], [180, "3 minutes"], [300, "5 minutes"], [600, "10 minutes"]].map(([seconds, label]) => (
                  <option key={seconds} value={seconds}>{label}</option>
                ))}
              </select>
            </label>
            <button className="action-button" disabled={busy}>{busy ? "Setting up your room…" : <>Create your room <span aria-hidden="true">↗</span></>}</button>
          </form>
        ) : (
          <form className="action-form join-form" onSubmit={joinRoom}>
            <label>Room code<input required maxLength={5} autoCapitalize="characters" value={join} onChange={(e) => setJoin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="E.G. A7K2Q" /></label>
            <button className="action-button">Join the room <span aria-hidden="true">↗</span></button>
            <p className="form-hint">Ask the room host to share their five-character code.</p>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="panel-foot"><span className="secure-mark" aria-hidden="true">✓</span> No account needed to get started</div>
      </div>
      <div className="landing-bottom"><span>GOOD THINGS TASTE BETTER SHARED</span><span>GARAM ADDA <b>·</b> GROUP ORDERING, MADE EASY</span></div>
    </section>
  );
}
