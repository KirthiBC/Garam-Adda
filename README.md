# Garam-Adda 🍛

**Real-time group food ordering and instant bill splitting**, built for **AWS Winter Hacks** by **Snow Coders** (Kirthi & Bhoomika).

Friends join a shared room with a short room code, add items from their own phones in real time, lock the order, scan the receipt (or enter prices manually), and settle up with an automatic per-person split.

---

## Demo Video
- **Link:** _[Add your Unlisted YouTube / Google Drive link here]_

---

## Key Features
- **Live Room Sync:** Create or join a room with a room code; every added item updates across all devices instantly via Socket.IO.
- **Order Timer & Lock:** Close orders cleanly when everyone is done and view a merged item tally.
- **Receipt OCR & Price Review:** Upload a receipt image to AWS S3 and extract totals/items with a reconciliation check, with editable inputs for packaging/delivery charges and manual overrides.
- **Instant Bill Splitting:** Calculates each person's exact share based on what they ordered plus shared charges.
- **Payment Tracking:** Members mark **"I've paid"** and the host taps **"Confirm"** to settle the room.

---

## Architecture
```[ React Frontend (Vite) ]
│   REST API + Socket.IO
▼
[ Node.js / Express Server ] ──► [ AWS DynamoDB (Rooms & Orders) ]
│
└──────────────────────► [ AWS S3 (receipts/ uploads) ]```

---

## Tech Stack
- **Frontend:** React, Vite, Socket.IO Client
- **Backend:** Node.js, Express.js, Socket.IO
- **Cloud / AWS (`ap-southeast-2` Sydney):** DynamoDB, S3

---

## Local Setup

### 1. Clone the repository
```bash
git clone https://github.com/KirthiBC/Garam-Adda.git
cd Garam-Adda```
