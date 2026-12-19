import { useState } from "react";
import Home from "./Home.jsx";
import Room from "./Room.jsx";

const codeFromUrl = () => new URLSearchParams(location.search).get("room")?.toUpperCase() || "";

function Mark() {
  return <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M9 18h20v7a9 9 0 0 1-9 9h-2a9 9 0 0 1-9-9v-7Zm20 2h2a5 5 0 0 1 0 10h-4M14 7c-2 3 2 4 0 7m7-7c-2 3 2 4 0 7" /></svg></span>;
}

const FLOATING_FOODS = [
  { icon: "🥟", x: "5%", drift: "7vw", size: 56, duration: 19, delay: -12 },
  { icon: "☕", x: "17%", drift: "-5vw", size: 48, duration: 23, delay: -4 },
  { icon: "🍜", x: "31%", drift: "8vw", size: 62, duration: 21, delay: -17 },
  { icon: "🥐", x: "45%", drift: "-7vw", size: 46, duration: 25, delay: -8 },
  { icon: "🍩", x: "59%", drift: "5vw", size: 52, duration: 20, delay: -15 },
  { icon: "🍵", x: "73%", drift: "-8vw", size: 58, duration: 24, delay: -2 },
  { icon: "🥪", x: "86%", drift: "6vw", size: 48, duration: 22, delay: -11 },
  { icon: "🍡", x: "95%", drift: "-5vw", size: 42, duration: 18, delay: -6 },
];

function FoodBubbles() {
  return <div className="food-fly-layer" aria-hidden="true">
    {FLOATING_FOODS.map((food, index) => <span
      className={`food-flyer food-flyer-${index % 4}`}
      key={`${food.icon}-${food.x}`}
      style={{ "--food-x": food.x, "--food-drift": food.drift, "--food-size": `${food.size}px`, "--food-duration": `${food.duration}s`, "--food-delay": `${food.delay}s` }}
    >{food.icon}</span>)}
  </div>;
}

export default function App() {
  const [code, setCode] = useState(codeFromUrl);

  function go(next) {
    history.pushState(null, "", next ? `?room=${encodeURIComponent(next)}` : "/");
    setCode(next);
  }

  return (
    <div className="app-shell">
      {!code && <FoodBubbles />}
      <header className="site-header">
        <button className="brand" onClick={() => go("")} aria-label="Garam Adda home"><Mark /><span>garam<span className="brand-accent">adda</span><small>GOOD FOOD. GOOD COMPANY.</small></span></button>
        <div className="header-note"><span className="header-spark">✳</span><span>Made for sharing</span>{code && <span className="room-label">ROOM {code}</span>}</div>
      </header>
      <main className={code ? "page-content room-content" : "page-content home-content"}>
        {code ? <Room key={code} code={code} leave={() => go("")} /> : <Home open={go} />}
      </main>
      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand"><Mark /><span>garam adda<small>GOOD FOOD. GOOD COMPANY.</small></span></div>
          <p className="footer-tagline">Bring everyone to the table.<br />We’ll make the order easier.</p>
          <div className="footer-tech"><span className="footer-label">BUILT WITH</span><span>React</span><i>·</i><span>Socket.IO</span><i>·</i><span>Amazon DynamoDB</span></div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} Garam Adda</span><span>MADE FOR SHARING <b>✳</b></span></div>
      </footer>
    </div>
  );
}
