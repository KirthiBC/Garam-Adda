import { io } from "socket.io-client";
const base = "http://localhost:3000";

const room = await (await fetch(base + "/api/rooms", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "Test", vendor: "Stall", minutes: 0.1 }), // locks in 6 seconds
})).json();
const code = room.roomCode;

const s = io(base);
s.on("room", (r) => console.log("ROOM:", r.status, JSON.stringify({ tally: r.tally, split: r.split })));
s.emit("join", code);

const call = (event, data) => new Promise((res) => s.emit(event, { roomCode: code, ...data }, res));

console.log(await call("addItem", { item: { person: "Kirthi", name: "Dark Hot Chocolate", qty: 2, tags: ["Extra Thick", "Less Sweet"] } }));
console.log(await call("addItem", { item: { person: "Priya", name: "dark hot chocolate", qty: 1, tags: ["less sweet", "extra thick"] } }));
console.log(await call("addItem", { item: { person: "Priya", name: "Masala Puri", qty: 1, tags: ["Medium Spicy"] } }));

await new Promise((r) => setTimeout(r, 7000)); // wait for the lock

console.log(await call("addItem", { item: { person: "Late", name: "Chai", qty: 1, tags: [] } })); // must fail
// console.log(await call("settle", {
//   prices: { "dark hot chocolate|extra thick|less sweet": 100, "masala puri|medium spicy": 60 },
//   packaging: 40,
// }));
// console.log(await call("markPaid", { person: "Priya" }));
// console.log(await call("confirmPaid", { person: "Priya" }));
// setTimeout(() => process.exit(), 1500);

console.log("SETTLE:", await call("settle", {
  prices: {
    "dark hot chocolate|extra thick|less sweet": 100,
    "masala puri|medium spicy": 60,
  },
  packaging: 40,
}));

console.log("PAID:", await call("markPaid", { person: "Priya" }));
console.log("CONFIRMED:", await call("confirmPaid", { person: "Priya" }));

setTimeout(() => process.exit(), 2500);