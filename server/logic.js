const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");

// "Dark Hot Chocolate" + tags in any order/case -> the same key
export function lineKey(item) {
  const tags = (item.tags || []).map(norm).filter(Boolean).sort();
  return [norm(item.name), ...tags].join("|");
}

// Merge identical items with identical tags
export function buildTally(items = []) {
  const map = new Map();
  for (const it of items) {
    const key = lineKey(it);
    if (!map.has(key)) {
      map.set(key, {
        key,
        name: String(it.name).trim(),
        tags: (it.tags || []).map((t) => String(t).trim()).filter(Boolean).sort(),
        qty: 0,
        people: [],
      });
    }
    const line = map.get(key);
    line.qty += Number(it.qty) || 1;
    if (!line.people.includes(it.person)) line.people.push(it.person);
  }
  return [...map.values()];
}

export function buildSplit(room) {
  const prices = room.prices || {};
  const packaging = Math.round((Number(room.packaging) || 0) * 100);
  const totals = new Map();
  const phones = new Map();
  for (const it of room.items || []) {
    const unit = Math.round((Number(prices[lineKey(it)]) || 0) * 100);
    totals.set(it.person, (totals.get(it.person) || 0) + unit * (Number(it.qty) || 1));
    phones.set(it.person, String(it.phone || ""));
  }
  const people = [...totals.keys()];
  if (!people.length) return [];
  const share = Math.floor(packaging / people.length);
  const extra = packaging - share * people.length;
  return people.map((person, i) => {
    const itemsTotal = totals.get(person);
    const pack = share + (i < extra ? 1 : 0);
    return {
      person,
      phone: phones.get(person) || "",
      items: itemsTotal / 100,
      packaging: pack / 100,
      total: (itemsTotal + pack) / 100,
      status: room.payments?.[person] || "unpaid", // unpaid | paid | confirmed
    };
  });
}
