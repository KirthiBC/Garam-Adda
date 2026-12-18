import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

const TAGS = ["Less Sweet", "Extra Thick", "Extra Hot", "Mild", "Medium Spicy", "Extra Spicy", "No Onion"];
const rupees = (n) => `₹${Number(n).toFixed(2)}`;
const STEPS = ["Order", "Prices", "Pay"];

export default function Room({ code, leave }) {
  const socket = useRef(null);
  const [room, setRoom] = useState(); // undefined = loading, null = missing
  const [now, setNow] = useState(Date.now());
  const [me, setMe] = useState(localStorage.getItem("me") || "");
  const [item, setItem] = useState({ name: "", qty: 1, tags: [] });
  const [prices, setPrices] = useState({});
  const [packaging, setPackaging] = useState("");
  const [message, setMessage] = useState("");
  const start = useRef(null);
  const host = localStorage.getItem(`host:${code}`) === "1";

  useEffect(() => {
    const s = io();
    socket.current = s;
    s.on("connect", () => s.emit("join", code));
    s.on("room", (r) => setRoom(r || null));
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { s.disconnect(); clearInterval(tick); };
  }, [code]);

  if (room === undefined) return <p>Opening room {code}…</p>;
  if (room === null)
    return <div className="card"><p>No room has the code {code}.</p><button onClick={leave}>Go back</button></div>;

  const left = Math.max(0, Math.ceil((room.lockAt - now) / 1000));
  start.current ??= Math.max(left, 1);
  const step = room.status === "settle" ? 2 : room.status === "open" && left > 0 ? 0 : 1;
  const name = me.trim();

  function send(event, data, done) {
    socket.current.timeout(5000).emit(event, { roomCode: code, ...data }, (err, res) => {
      if (err) return setMessage("No reply from the server. Check before trying again.");
      if (!res.ok) return setMessage(res.error || "That didn’t work. Try again.");
      setMessage("");
      done?.();
    });
  }

  function add(e) {
    e.preventDefault();
    if (!name || !item.name.trim()) return setMessage("Enter your name and the item.");
    localStorage.setItem("me", name);
    send("addItem", { item: { person: name, name: item.name.trim(), qty: Number(item.qty), tags: item.tags } },
      () => setItem({ name: "", qty: 1, tags: [] }));
  }

  const toggle = (t) =>
    setItem({ ...item, tags: item.tags.includes(t) ? item.tags.filter((x) => x !== t) : [...item.tags, t] });

  function settle(e) {
    e.preventDefault();
    send("settle", { prices, packaging });
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(location.href);
      setMessage("Invite link copied");
    } catch {
      setMessage(`Share this code: ${code}`);
    }
  }

  const paid = room.split.filter((p) => p.status === "confirmed").length;

  return (
    <>
      <header className="top">
        <div>
          <h2>{room.name}</h2>
          <p>from {room.vendor}</p>
        </div>
        <button className="chip" onClick={share}>{code} · Invite</button>
      </header>

      <ol className="steps">
        {STEPS.map((s, i) => <li key={s} className={i <= step ? "on" : ""} aria-current={i === step ? "step" : undefined}>{s}</li>)}
      </ol>

      {step === 0 && (
        <>
          <div className="ring" style={{ "--p": `${Math.min(100, (left / start.current) * 100)}%` }}>
            <div><strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</strong><span>left to order</span></div>
          </div>
          <form className="card" onSubmit={add}>
            <label>Your name<input required value={me} onChange={(e) => setMe(e.target.value)} /></label>
            <div className="row">
              <label>Item<input required value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} placeholder="Dark hot chocolate" /></label>
              <label>Qty<input required type="number" min="1" value={item.qty} onChange={(e) => setItem({ ...item, qty: e.target.value })} /></label>
            </div>
            <div className="tags">
              {TAGS.map((t) => <button type="button" key={t} className="tag" aria-pressed={item.tags.includes(t)} onClick={() => toggle(t)}>{t}</button>)}
            </div>
            <button>Add to order</button>
          </form>
        </>
      )}

      {step < 2 && (
        <form className="card" onSubmit={settle}>
          <h2>{step ? "Orders are closed" : "The group order"}</h2>
          {!room.tally.length && <p>No items yet.</p>}
          {room.tally.map((l) => (
            <div className="line" key={l.key}>
              <b className="qty">{l.qty}×</b>
              <div>
                <b>{l.name}</b>
                <small>{[...l.tags, l.people.join(", ")].join(" · ")}</small>
              </div>
              {step === 1 && host && (
                <input className="price" required type="number" min="0" step="0.01" placeholder="₹ each" aria-label={`Price of one ${l.name}`}
                  value={prices[l.key] ?? ""} onChange={(e) => setPrices({ ...prices, [l.key]: Number(e.target.value) })} />
              )}
            </div>
          ))}
          {step === 1 && host && room.tally.length > 0 && (
            <>
              <label>Packaging charge (₹)<input type="number" min="0" step="0.01" value={packaging} onChange={(e) => setPackaging(e.target.value)} /></label>
              <button>Split the bill</button>
            </>
          )}
          {step === 1 && !host && <p>Waiting for the host to enter prices.</p>}
        </form>
      )}

      {step === 2 && (
        <section className="receipt">
          <h2>Who pays what</h2>
          <p>{paid} of {room.split.length} confirmed</p>
          <progress value={paid} max={room.split.length || 1} />
          {room.split.map((p) => (
            <div className="line" key={p.person}>
              <div>
                <b>{p.person}</b>
                <small>Items {rupees(p.items)} + packaging {rupees(p.packaging)}</small>
              </div>
              <b className="amount">{rupees(p.total)}</b>
              {p.status === "confirmed" && <span className="stamp">Paid</span>}
              {p.status === "paid" && (host
                ? <button onClick={() => send("confirmPaid", { person: p.person })}>Confirm</button>
                : <small>Waiting for host</small>)}
              {p.status === "unpaid" && <button onClick={() => send("markPaid", { person: p.person })}>I’ve paid</button>}
            </div>
          ))}
          <p className="sum">Total {rupees(room.split.reduce((a, p) => a + p.total, 0))}</p>
        </section>
      )}

      {message && <p className="toast" role="status">{message}</p>}
      <button className="chip" onClick={leave}>Leave room</button>
    </>
  );
}
