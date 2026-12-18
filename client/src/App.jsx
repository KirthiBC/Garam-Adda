import { useState } from "react";
import Home from "./Home.jsx";
import Room from "./Room.jsx";

const codeFromUrl = () => new URLSearchParams(location.search).get("room")?.toUpperCase() || "";

export default function App() {
  const [code, setCode] = useState(codeFromUrl);

  function go(next) {
    history.pushState(null, "", next ? `?room=${next}` : "/");
    setCode(next);
  }

  return (
    <main>
      <h1 className="brand">Garam Adda</h1>
      {code ? <Room key={code} code={code} leave={() => go("")} /> : <Home open={go} />}
    </main>
  );
}
