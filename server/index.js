import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { Server } from "socket.io";
import { customAlphabet, nanoid } from "nanoid";
import { createRoom, getRoom, addItem, setStatus } from "./db.js";

const app = express();
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
const makeCode = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 5);

// CORS for her Vite dev server calling the API from another port
app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

function scheduleLock(roomCode, lockAt) {
  setTimeout(async () => {
    await setStatus(roomCode, "locked");
    io.to(roomCode).emit("room", await getRoom(roomCode));
  }, Math.max(lockAt - Date.now(), 0));
}

app.post("/api/rooms", async (req, res) => {
  try {
    const { name, vendor, minutes = 10 } = req.body;
    const room = {
      roomCode: makeCode(), name, vendor,
      status: "open", lockAt: Date.now() + minutes * 60000, items: [],
    };
    await createRoom(room);
    scheduleLock(room.roomCode, room.lockAt);
    res.json(room);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Could not create room" });
  }
});

app.get("/api/rooms/:code", async (req, res) => {
  try {
    const room = await getRoom(req.params.code.toUpperCase());
    room ? res.json(room) : res.status(404).json({ error: "Room not found" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

io.on("connection", (socket) => {
  socket.on("join", async (code) => {
    const roomCode = String(code).toUpperCase();
    socket.join(roomCode);
    socket.emit("room", await getRoom(roomCode));
  });

  socket.on("addItem", async ({ roomCode, item }, ack) => {
    try {
      const code = String(roomCode).toUpperCase();
      const room = await addItem(code, { id: nanoid(6), ...item });
      io.to(code).emit("room", room);
      ack?.({ ok: true });
    } catch {
      ack?.({ ok: false, error: "Room is locked" });
    }
  });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(__dirname, "../client/dist")));

server.listen(process.env.PORT || 3000, () => console.log("Server running on port", process.env.PORT || 3000));