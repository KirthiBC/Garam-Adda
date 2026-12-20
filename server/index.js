// import "dotenv/config";
// import express from "express";
// import http from "http";
// import path from "path";
// import { fileURLToPath } from "url";
// import { Server } from "socket.io";
// import { customAlphabet, nanoid } from "nanoid";
// import { createRoom, getRoom, addItem, setStatus } from "./db.js";

// const app = express();
// app.use(express.json());
// const server = http.createServer(app);
// const io = new Server(server, { cors: { origin: "*" } });
// const makeCode = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 5);

// // CORS for her Vite dev server calling the API from another port
// app.use((req, res, next) => {
//   res.set("Access-Control-Allow-Origin", "*");
//   res.set("Access-Control-Allow-Headers", "Content-Type");
//   if (req.method === "OPTIONS") return res.sendStatus(204);
//   next();
// });

// function scheduleLock(roomCode, lockAt) {
//   setTimeout(async () => {
//     await setStatus(roomCode, "locked");
//     io.to(roomCode).emit("room", await getRoom(roomCode));
//   }, Math.max(lockAt - Date.now(), 0));
// }

// app.post("/api/rooms", async (req, res) => {
//   try {
//     const { name, vendor, minutes = 10 } = req.body;
//     const room = {
//       roomCode: makeCode(), name, vendor,
//       status: "open", lockAt: Date.now() + minutes * 60000, items: [],
//     };
//     await createRoom(room);
//     scheduleLock(room.roomCode, room.lockAt);
//     res.json(room);
//   } catch (e) {
//     console.error(e);
//     res.status(500).json({ error: "Could not create room" });
//   }
// });

// app.get("/api/rooms/:code", async (req, res) => {
//   try {
//     const room = await getRoom(req.params.code.toUpperCase());
//     room ? res.json(room) : res.status(404).json({ error: "Room not found" });
//   } catch (e) {
//     console.error(e);
//     res.status(500).json({ error: "Server error" });
//   }
// });

// io.on("connection", (socket) => {
//   socket.on("join", async (code) => {
//     const roomCode = String(code).toUpperCase();
//     socket.join(roomCode);
//     socket.emit("room", await getRoom(roomCode));
//   });

//   socket.on("addItem", async ({ roomCode, item }, ack) => {
//     try {
//       const code = String(roomCode).toUpperCase();
//       const room = await addItem(code, { id: nanoid(6), ...item });
//       io.to(code).emit("room", room);
//       ack?.({ ok: true });
//     } catch {
//       ack?.({ ok: false, error: "Room is locked" });
//     }
//   });
// });

// const __dirname = path.dirname(fileURLToPath(import.meta.url));
// app.use(express.static(path.join(__dirname, "../client/dist")));

// server.listen(process.env.PORT || 3000, () => console.log("Server running on port", process.env.PORT || 3000));

import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { Server } from "socket.io";
import { customAlphabet, nanoid } from "nanoid";
import { createRoom, getRoom, addItem, lockIfOpen, settleRoom, setPayment } from "./db.js";
import { buildTally, buildSplit } from "./logic.js";
import { normalizeRoomCode,
         validateCreateRoom,
         validateAddItem,
         validateSettle,
         validatePersonAction,} from "./validation.js";
import multer from "multer";
import {uploadAndScanReceipt} from "./receipt.js";

const app = express();
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
const makeCode = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 5);

app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Every room we send includes the computed tally and split
const view = (room) => {
  if (!room) return room;
  const safeItems = (room.items || []).map(({ phone, ...item }) => item);
  const safeSplit = room.status === "settle" ? buildSplit(room) : [];
  return {
    ...room,
    items: safeItems,
    tally: buildTally(room.items),
    split: safeSplit,
  };
};

const broadcast = async (code) => io.to(code).emit("room", view(await getRoom(code)));

function scheduleLock(roomCode, lockAt) {
  setTimeout(async () => {
    await lockIfOpen(roomCode);
    await broadcast(roomCode);
  }, Math.max(lockAt - Date.now(), 0));
}

app.post("/api/rooms", async (req, res) => {
  try {
    const parsed = validateCreateRoom({
      ...req.body,
      durationSeconds: req.body?.durationSeconds ?? 60,
    });

    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error });
    }
    const { name, vendor, durationSeconds } = parsed.value;

    const room = {
      roomCode: makeCode(), name, vendor,
      status: "open", lockAt: Date.now() + durationSeconds * 1000,
      items: [], prices: {}, packaging: 0, payments: {},
    };
    await createRoom(room);
    scheduleLock(room.roomCode, room.lockAt);
    res.json(view(room));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Could not create room" });
  }
});

app.get("/api/rooms/:code", async (req, res) => {
  try {
    const roomCode=normalizeRoomCode(req.params.code);
    if(!roomCode){
      return res.status(400).json({error: "Invalid room code"});
    }
    const room = await getRoom(roomCode);
    room ? res.json(view(room)) : res.status(404).json({ error: "Room not found" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

io.on("connection", (socket) => {
  socket.on("join", async (code) => {
    const roomCode = normalizeRoomCode(code);
    if (!roomCode) return socket.emit("room", null);
    try {
      const room = await getRoom(roomCode);
      if (!room) return socket.emit("room", null);
      socket.join(roomCode);
      socket.emit("room", view(room));
    } catch (err) {
      console.error("JOIN ROOM ERROR:", err);
      socket.emit("room", null);
    }
  });


  // socket.on("addItem", async ({ roomCode, item }, ack) => {
  //   try {
  //     const code = up(roomCode);
  //     await addItem(code, { id: nanoid(6), ...item });
  //     await broadcast(code);
  //     ack?.({ ok: true });
  //   } catch {
  //     ack?.({ ok: false, error: "Room is locked" });
  //   }
  // });
  socket.on("addItem",async(payload,ack)=> {
    const parsed=validateAddItem(payload);
    if(!parsed.ok) return ack?. ({ok:false,error:parsed.error});

    try{
       const{roomCode,item}=parsed.value;
       await addItem(roomCode,{id:nanoid(6),...item});
       await broadcast(roomCode);
       ack?.({ok:true});
    }
    catch(err){
      if(err?.name==="ConditionalCheckFailedException") {
        return ack?.({ok:false,error:"Room is locked"});
      }

      console.error("ADD_ITEM ERROR: ",err);
      ack?.({ok:false,error:"Could not add item."});
    }
  });

  socket.on("endTimer", async ({ roomCode }, ack) => {
    const code = normalizeRoomCode(roomCode);
    if (!code) return ack?.({ ok: false, error: "Invalid room code." });
    try {
      const current = await getRoom(code);
      if (!current || current.status !== "open") {
        return ack?.({ ok: false, error: "This order is already closed." });
      }
      await lockIfOpen(code);
      await broadcast(code);
      ack?.({ ok: true });
    } catch (err) {
      console.error("END TIMER ERROR:", err);
      ack?.({ ok: false, error: "Could not end the timer." });
    }
  });

  // Host enters prices (keyed by tally line key) + packaging, room moves to "settle"
  // socket.on("settle", async ({ roomCode, prices, packaging }, ack) => {
  //   try {
  //     const code = up(roomCode);
  //     await settleRoom(code, prices || {}, Number(packaging) || 0);
  //     await broadcast(code);
  //     ack?.({ ok: true });
  //   } catch {
  //     ack?.({ ok: false, error: "Room must be locked first" });
  //   }
  // });

  socket.on("settle", async (payload, ack) => {
  const parsed = validateSettle(payload);
  if (!parsed.ok) return ack?.({ ok: false, error: parsed.error });

  try {
    const { roomCode, prices, packaging } = parsed.value;
    await settleRoom(roomCode, prices, packaging);
    await broadcast(roomCode);
    ack?.({ ok: true });
  } catch (err) {
    console.error("SETTLE ERROR:", err);
    ack?.({ ok: false, error: "Could not settle room" });
  }
});


  // Friend taps "I've Paid"
//   socket.on("markPaid", async ({ roomCode, person }, ack) => {
//     try {
//       const code = up(roomCode);
//       await setPayment(code, person, "paid");
//       await broadcast(code);
//       ack?.({ ok: true });
//     // } catch {
//     //   ack?.({ ok: false });
//     // }
//     } catch (err) {
//   console.error("PAYMENT ERROR:", err);
//   ack?.({ ok: false });
// }
//   });

//   // Host taps "Confirm"
//   socket.on("confirmPaid", async ({ roomCode, person }, ack) => {
//     try {
//       const code = up(roomCode);
//       await setPayment(code, person, "confirmed");
//       await broadcast(code);
//       ack?.({ ok: true });
//     // } catch {
//     //   ack?.({ ok: false });
//     // }
//     } catch (err) {
//   console.error("PAYMENT ERROR:", err);
//   ack?.({ ok: false });
// }
//   });
// });

socket.on("markPaid", async (payload, ack) => {
  const parsed = validatePersonAction(payload);
  if (!parsed.ok) return ack?.({ ok: false, error: parsed.error });

  try {
    const { roomCode, person } = parsed.value;
    await setPayment(roomCode, person, "paid");
    await broadcast(roomCode);
    ack?.({ ok: true });
  } catch (err) {
    console.error("PAYMENT ERROR:", err);
    ack?.({ ok: false, error: "Could not mark paid" });
  }
});

socket.on("confirmPaid", async (payload, ack) => {
  const parsed = validatePersonAction(payload);
  if (!parsed.ok) return ack?.({ ok: false, error: parsed.error });

  try {
    const { roomCode, person } = parsed.value;
    await setPayment(roomCode, person, "confirmed");
    await broadcast(roomCode);
    ack?.({ ok: true });
  } catch (err) {
    console.error("PAYMENT ERROR:", err);
    ack?.({ ok: false, error: "Could not confirm payment" });
  }
});

});

const upload=multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:5*1024*1024}, //5mb
  fileFilter:(_req,file,cb)=> {
    const allowed=["image/jpeg","image/png","image/webp"];

    if(allowed.includes(file.mimetype))
      return cb(null,true);
    cb(new Error("Only JPG,PNG, or WEBP images are allowed."));
  },
});

app.post("/api/rooms/:code/receipt", (req, res) => {
  upload.single("receipt")(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || "Invalid upload" });
    }

    const roomCode = normalizeRoomCode(req.params.code);
    if (!roomCode) {
      return res.status(400).json({ error: "Invalid room code" });
    }

    if (!req.file) {
      return res.status(400).json({ error: "Receipt image is required (field: receipt)" });
    }

    try {
      const room = await getRoom(roomCode);
      if (!room) {
        return res.status(404).json({ error: "Room not found" });
      }

      const parsed = await uploadAndScanReceipt({ roomCode, file: req.file });
      res.json({ ok: true, roomCode, ...parsed });
    } catch (err) {
      console.error("RECEIPT SCAN ERROR:", err);
      res.status(500).json({ error: "Could not scan receipt" });
    }
  });
});


const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(__dirname, "../client/dist")));

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log("Server running on port", port));
