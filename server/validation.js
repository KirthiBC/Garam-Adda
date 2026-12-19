const ROOM_CODE_RE = /^[A-Z0-9]{4,10}$/;

export function normalizeRoomCode(code) {
  if (typeof code !== "string") return null;
  const cleaned = code.trim().toUpperCase();
  return ROOM_CODE_RE.test(cleaned) ? cleaned : null;
}

export function cleanText(value, maxLen = 100) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, maxLen);
}

export function validateCreateRoom(body) {
  const name = cleanText(body?.name, 80);
  const vendor = cleanText(body?.vendor, 80);
  const durationSeconds = Number(body?.durationSeconds);
  const allowedDurations = [10, 60, 180, 300, 600];

  if (!name) return { ok: false, error: "Room name is required" };
  if (!vendor) return { ok: false, error: "Vendor name is required" };
  if (!allowedDurations.includes(durationSeconds)) {
    return { ok: false, error: "Choose one of the available order durations" };
  }

  return { ok: true, value: { name, vendor, durationSeconds } };
}

export function validateAddItem(payload) {
  const roomCode = normalizeRoomCode(payload?.roomCode);
  if (!roomCode) return { ok: false, error: "Invalid room code" };

  const item = payload?.item;
  const person = cleanText(item?.person, 50);
  const rawPhone = typeof item?.phone === "string" ? item.phone.trim() : "";
  const phoneDigits = rawPhone.replace(/\D/g, "");
  const name = cleanText(item?.name, 100);
  const qty = Number(item?.qty);

  if (!person) return { ok: false, error: "Person name is required" };
  if (!/^\+?[\d\s()-]+$/.test(rawPhone) || phoneDigits.length < 8 || phoneDigits.length > 15) {
    return { ok: false, error: "Enter a valid phone number with its country code" };
  }
  if (!name) return { ok: false, error: "Item name is required" };
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    return { ok: false, error: "Quantity must be an integer from 1 to 50" };
  }

  const rawTags = Array.isArray(item?.tags) ? item.tags : [];
  const tags = rawTags
    .map((t) => cleanText(t, 30))
    .filter(Boolean)
    .slice(0, 10);

  return { ok: true, value: { roomCode, item: { person, phone: phoneDigits, name, qty, tags } } };
}

export function validateSettle(payload) {
  const roomCode = normalizeRoomCode(payload?.roomCode);
  if (!roomCode) return { ok: false, error: "Invalid room code" };

  const rawPrices = payload?.prices;
  if (!rawPrices || typeof rawPrices !== "object" || Array.isArray(rawPrices)) {
    return { ok: false, error: "Prices map is required" };
  }

  const prices = {};
  for (const [key, val] of Object.entries(rawPrices)) {
    const cleanKey = cleanText(key, 160);
    const num = Number(val);
    if (!cleanKey) continue;
    if (!Number.isFinite(num) || num < 0 || num > 100000) {
      return { ok: false, error: `Invalid price for ${cleanKey}` };
    }
    prices[cleanKey] = num;
  }

  const packaging = Number(payload?.packaging ?? 0);
  if (!Number.isFinite(packaging) || packaging < 0 || packaging > 100000) {
    return { ok: false, error: "Invalid packaging charge" };
  }

  return { ok: true, value: { roomCode, prices, packaging } };
}

export function validatePersonAction(payload) {
  const roomCode = normalizeRoomCode(payload?.roomCode);
  const person = cleanText(payload?.person, 50);
  if (!roomCode) return { ok: false, error: "Invalid room code" };
  if (!person) return { ok: false, error: "Person name is required" };
  return { ok: true, value: { roomCode, person } };
}
