import { useState } from "react";

export default function Home({ open }) {
  const [form, setForm] = useState({ name: "", vendor: "", minutes: 10 });
  const [join, setJoin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, minutes: Number(form.minutes) }),
      });
      if (!res.ok) throw new Error();
      const { roomCode } = await res.json();
      localStorage.setItem(`host:${roomCode}`, "1");
      open(roomCode);
    } catch {
      setError("Couldn’t create the room. Check the server terminal.");
      setBusy(false);
    }
  }

  async function joinRoom(e) {
    e.preventDefault();
    const code = join.trim().toUpperCase();
    try {
      const res = await fetch(`/api/rooms/${code}`);
      if (res.ok) open(code);
      else setError(res.status === 404 ? "No room has that code." : "Server error. Try again.");
    } catch {
      setError("Can’t reach the server.");
    }
  }

  return (
    <>
      <div className="hero">
        <div className="cup" aria-hidden="true"><i /><i /><i /></div>
        <p>One room, everyone’s cravings, a bill that splits itself.</p>
      </div>
      <form className="card" onSubmit={create}>
        <h2>Start a room</h2>
        <label>Room name<input required value={form.name} onChange={set("name")} placeholder="Friday chai gang" /></label>
        <label>Ordering from<input required value={form.vendor} onChange={set("vendor")} placeholder="Corner stall" /></label>
        <label>Orders close in
          <select value={form.minutes} onChange={set("minutes")}>
            {[2, 5, 10, 15, 30].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </label>
        <button disabled={busy}>{busy ? "Creating…" : "Create room"}</button>
      </form>
      <form className="card glass" onSubmit={joinRoom}>
        <h2>Join your friends</h2>
        <div className="join">
          <input required maxLength={5} aria-label="Room code" placeholder="CODE" value={join} onChange={(e) => setJoin(e.target.value.toUpperCase())} />
          <button>Join room</button>
        </div>
      </form>
      {error && <p className="toast" role="alert">{error}</p>}
    </>
  );
}
