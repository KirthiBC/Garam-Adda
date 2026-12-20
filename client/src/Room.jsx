import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";


const TAGS = ["Less Sweet", "Extra Thick", "Extra Hot", "Mild", "Medium Spicy", "Extra Spicy", "No Onion"];
const FOOD_MENU = [
  ["Paneer Butter Masala", "North Indian favourite", "paneer-butter-masala", "🍛"],
  ["Butter Naan", "Fresh from the tandoor", "butter-naan", "🫓"],
  ["Fresh Lime Soda", "Cool and refreshing", "fresh-lime-soda", "🍋"],
  ["Masala Dosa", "South Indian classic", "masala-dosa", "🥞"],
  ["Idli Sambar", "Soft, warm and comforting", "idli-sambar", "🥣"],
  ["Medu Vada", "Crispy lentil fritters", "medu-vada", "🍩"],
  ["Pav Bhaji", "Mumbai street-food favourite", "pav-bhaji", "🥘"],
  ["Chole Bhature", "A hearty Punjabi plate", "chole-bhature", "🍲"],
  ["Veg Biryani", "Fragrant spiced rice", "veg-biryani", "🍚"],
  ["Jeera Rice", "Aromatic cumin rice", "jeera-rice", "🍚"],
  ["Dal Makhani", "Slow-cooked and creamy", "dal-makhani", "🥘"],
  ["Palak Paneer", "Paneer in spinach gravy", "palak-paneer", "🥬"],
  ["Veg Fried Rice", "Wok-tossed vegetables", "veg-fried-rice", "🍛"],
  ["Hakka Noodles", "Street-style noodles", "hakka-noodles", "🍜"],
  ["Veg Manchurian", "Tangy Indo-Chinese favourite", "veg-manchurian", "🥡"],
  ["Samosa", "Crispy potato-filled snack", "samosa", "🥟"],
  ["Paneer Tikka", "Smoky tandoor bites", "paneer-tikka", "🍢"],
  ["Aloo Paratha", "Stuffed and griddled", "aloo-paratha", "🫓"],
  ["Gobi Manchurian", "Crispy cauliflower bites", "gobi-manchurian", "🥦"],
  ["Masala Chai", "Indian spiced tea", "masala-chai", "☕"],
  ["Mango Lassi", "Chilled mango yogurt drink", "mango-lassi", "🥭"],
  ["Cold Coffee", "Chilled and creamy", "cold-coffee", "🥤"],
  ["Gulab Jamun", "Warm syrup-soaked dessert", "gulab-jamun", "🍮"],
  ["Gajar Halwa", "Carrot and cardamom dessert", "gajar-halwa", "🥕"],
  ["Chocolate Brownie", "Rich chocolate treat", "chocolate-brownie", "🍫"],
].map(([name, description, image, emoji]) => ({ name, description, image: `/menu/${image}.svg`, emoji }));
const rupees = (n) => `₹${Number(n).toFixed(2)}`;
const STEPS = ["Order", "Prices", "Pay"];

export default function Room({ code, leave }) {
  const socket = useRef(null);
  const [room, setRoom] = useState(); // undefined = loading, null = missing
  const [now, setNow] = useState(Date.now());
  const [me, setMe] = useState(localStorage.getItem("me") || "");
  const [phone, setPhone] = useState(localStorage.getItem("phone") || "");
  const [item, setItem] = useState({ name: "", qty: 1, tags: [] });
  const [prices, setPrices] = useState({});
  const [packaging, setPackaging] = useState("");
  const [message, setMessage] = useState("");
  const start = useRef(null);
  const host = localStorage.getItem(`host:${code}`) === "1";
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptScan, setReceiptScan] = useState(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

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
      done?.(res);
    });
  }

  function add(e) {
    e.preventDefault();
    const phoneDigits = phone.replace(/\D/g, "");
    if (!name || !item.name.trim()) return setMessage("Enter your name and the item.");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      return setMessage("Enter a valid phone number with its country code, such as +91 98765 43210.");
    }
    localStorage.setItem("me", name);
    localStorage.setItem("phone", phone);
    send("addItem", { item: { person: name, phone: phoneDigits, name: item.name.trim(), qty: Number(item.qty), tags: item.tags } },
      () => setItem({ name: "", qty: 1, tags: [] }));
  }

  const toggle = (t) =>
    setItem({ ...item, tags: item.tags.includes(t) ? item.tags.filter((x) => x !== t) : [...item.tags, t] });

  function settle(e) {
    e.preventDefault();
    send("settle", { prices, packaging });
  }
  async function uploadReceipt() {
    if (!receiptFile) {
      setMessage("Choose a receipt image first.");
      return;
    }
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(receiptFile.type)) {
      setMessage("Choose a JPG, PNG, or WEBP image.");
      return;
    }
    if (receiptFile.size > 5 * 1024 * 1024) {
      setMessage("Receipt images must be 5 MB or smaller.");
      return;
    }

    const formData = new FormData();
    formData.append("receipt", receiptFile);

    setUploadingReceipt(true);
    setMessage("");

    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/receipt`,
        { method: "POST", body: formData }
      );

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Receipt scan failed.");
      }

      setReceiptScan(result);

      // Fill prices for order items whose names match the receipt.
      const normalize = (text) =>
        text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

      const matchedPrices = {};
      for (const line of room.tally) {
        const match = result.items?.find(
          (receiptItem) => !receiptItem.uncertain && normalize(receiptItem.name) === normalize(line.name)
        );

        if (match) {
          const quantity = Math.max(1, Number(match.qty) || 1);
          matchedPrices[line.key] = Number((match.price / quantity).toFixed(2));
        }
      }

      setPrices((current) => ({ ...current, ...matchedPrices }));
      setMessage(
        `${Object.keys(matchedPrices).length} matching item price(s) filled. Review them before splitting.`
      );
    } catch (error) {
      setMessage(error.message || "Couldn’t upload the receipt.");
    } finally {
      setUploadingReceipt(false);
    }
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
  const myPayment = room.split.find((p) => p.person === name);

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
          <div className="timer-row">
            <div className="ring" style={{ "--p": `${Math.min(100, (left / start.current) * 100)}%` }}>
              <div><strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</strong><span>left to order</span></div>
            </div>
            {host && <button type="button" className="end-timer-button" onClick={() => send("endTimer", {}, () => setMessage("Orders are closed."))}>
              End timer
            </button>}
          </div>
          <section className="food-menu" aria-labelledby="food-menu-title">
            <div className="food-menu-heading">
              <div>
                <span className="food-menu-eyebrow">QUICK PICKS</span>
                <h2 id="food-menu-title">Popular menu</h2>
              </div>
              <p>Tap a dish to fill its name below</p>
            </div>
            <div className="food-menu-grid">
              {FOOD_MENU.map((food) => (
                <button
                  className={`food-menu-card${item.name === food.name ? " selected" : ""}`}
                  type="button"
                  key={food.name}
                  aria-pressed={item.name === food.name}
                  onClick={() => setItem({ ...item, name: food.name })}
                >
                  <span className="food-menu-art">
                    <span className="food-menu-emoji" aria-hidden="true">{food.emoji}</span>
                    <img src={food.image} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} />
                  </span>
                  <span className="food-menu-card-copy">
                    <strong>{food.name}</strong>
                    <small>{food.description}</small>
                  </span>
                  <span className="food-menu-add" aria-hidden="true">+</span>
                </button>
              ))}
            </div>
          </section>
          <form className="card" onSubmit={add}>
            <label>Your name<input required value={me} onChange={(e) => setMe(e.target.value)} /></label>
            <label>Phone number
              <input
                required
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                aria-describedby="phone-help"
              />
              <small id="phone-help">Include your country code, e.g. +91 98765 43210.</small>
            </label>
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
          {step === 1 && host && (
  <section className="receipt-upload">
    <div>
      <strong>Scan a receipt</strong>
      <p>Upload a JPG, PNG, or WEBP image, up to 5 MB.</p>
    </div>

    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      onChange={(event) => {
        const file = event.target.files?.[0] || null;
        setReceiptFile(file);
        setReceiptScan(null);
        setMessage("");
      }}
    />

    <button
      type="button"
      disabled={!receiptFile || uploadingReceipt}
      onClick={uploadReceipt}
    >
      {uploadingReceipt ? "Scanning receipt…" : "Upload and scan"}
    </button>

    {receiptScan && (
      <div className="scan-results">
        <strong>Receipt scan</strong>
        <p>
          Subtotal estimate: {receiptScan.summary?.subtotal != null ? rupees(receiptScan.summary.subtotal) : "Not detected"}
          {receiptScan.summary?.tax != null &&
            ` · Tax: ${rupees(receiptScan.summary.tax)}`}
          {` · Total: ${receiptScan.summary?.total != null ? rupees(receiptScan.summary.total) : "Not detected"}`}
        </p>

        {receiptScan.summary?.printedSubtotal != null &&
          receiptScan.summary.printedSubtotal !== receiptScan.summary.subtotal && (
            <small>
              OCR read the printed subtotal as {rupees(receiptScan.summary.printedSubtotal)}; the estimate above was reconciled from the total.
            </small>
          )}

        {receiptScan.summary?.itemsSubtotal != null && (
          <small>Sum of detected item rows: {rupees(receiptScan.summary.itemsSubtotal)}</small>
        )}

        {receiptScan.items?.length > 0 && (
          <ul className="scan-item-list">
            {receiptScan.items.map((line, index) => (
              <li key={`${line.name}-${index}`}>
                <span>{line.name} × {line.qty}{line.uncertain ? " · check price" : ""}</span>
                <strong>{rupees(line.price)}</strong>
              </li>
            ))}
          </ul>
        )}

        {receiptScan.summary?.needsReview && (
          <div className="scan-review" role="status">
            <strong>Please check these receipt values</strong>
            <ul>
              {receiptScan.summary.reviewReasons?.map((reason, index) => (
                <li key={index}>{reason}</li>
              )) || <li>Some scanned values may need correction.</li>}
            </ul>
          </div>
        )}

        {receiptScan.storageWarning && <small>{receiptScan.storageWarning}</small>}

        <small>
          Add any packaging or delivery charge separately, then check the
          filled prices before splitting the bill.
        </small>
      </div>
    )}
  </section>
)}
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
          {myPayment?.status === "confirmed" && (
            <div className="payment-success" role="status">
              <span className="payment-success-emoji" aria-hidden="true">👍</span>
              <div><strong>Payment confirmed successfully!</strong><small>Your share of {rupees(myPayment.total)} is marked as paid.</small></div>
            </div>
          )}
          {myPayment?.status === "paid" && (
            <div className="payment-pending" role="status">
              👍 Payment marked. Waiting for the host to confirm it.
            </div>
          )}
          {room.split.map((p) => (
            <div className="line" key={p.person}>
              <div>
                <b>{p.person}</b>
                <small>Items {rupees(p.items)} + packaging {rupees(p.packaging)}</small>
              </div>
              <b className="amount">{rupees(p.total)}</b>
              {host && p.phone && (
                <a
                  className="contact-link"
                  href={`https://wa.me/${String(p.phone).replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${p.person}, your share for ${room.vendor} is ${rupees(p.total)}. Room code: ${code}.`)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Message on WhatsApp
                </a>
              )}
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
