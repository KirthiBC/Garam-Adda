import { createWorker } from "tesseract.js";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const bucket = process.env.RECEIPT_BUCKET;
const s3 = new S3Client({
  region: process.env.AWS_REGION || "ap-southeast-2",
});

function extractNumbers(text) {
  return [...(text || "").replace(/,/g, "").matchAll(/(\d+(?:\.\d{1,2})?)/g)].map((m) =>
    Number.parseFloat(m[1])
  );
}

export async function uploadAndScanReceipt({ roomCode, file }) {
  const ext =
    file.mimetype === "image/png"
      ? "png"
      : file.mimetype === "image/webp"
        ? "webp"
        : "jpg";
  const key = `receipts/${roomCode}/${Date.now()}.${ext}`;

  if (bucket) {
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        })
      );
    } catch (e) {
      console.warn("S3 upload skipped:", e.message);
    }
  }

  let rawText = "";
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(file.buffer);
    rawText = data?.text || "";
  } finally {
    await worker.terminate();
  }

  const cleaned = rawText.replace(/[₹]/g, " ");

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items = [];
  const seen = new Set();
  let subtotal = null;
  let tax = null;
  let total = null;
  let needsReview = false;

  const ignoreLine =
    /\b(invoice|table|date|mode|cash|card|upi|save paper|time|receipt|garden restaurant|urban estate|jalandhar)\b/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextLine = lines[i + 1] || "";

    if (/\b(sub[\s-]?total)\b/i.test(line)) {
      const nums = extractNumbers(`${line} ${nextLine}`).filter((n) => n >= 50);
      const val = nums.at(-1);
      if (Number.isFinite(val)) subtotal = val;
      continue;
    }

    if (/\b(cgst|sgst|gst|tax|vat)\b/i.test(line)) {
      const combined = /(%|₹|rs\.?|:)\s*$/i.test(line) ? `${line} ${nextLine}` : line;
      const nums = extractNumbers(combined).filter((n) => !line.includes(`${n}%`));
      const val = nums.at(-1);
      if (Number.isFinite(val)) tax = Number(((tax ?? 0) + val).toFixed(2));
      continue;
    }

    if (/\b(grand\s*total|total)\b/i.test(line) && !/sub[\s-]?total/i.test(line)) {
      const combined = /(₹|rs\.?|:)\s*$/i.test(line) ? `${line} ${nextLine}` : line;
      const nums = extractNumbers(combined);
      const val = nums.at(-1);
      if (Number.isFinite(val)) total = val;
      continue;
    }

    if (ignoreLine.test(line)) continue;

    const rowMatch = line.match(
      /^([A-Za-z][A-Za-z\s&'-]{1,40}?)\s+(?:[₹$]|rs\.?|x)?\s*(\d+(?:\.\d{1,2})?)(?:\s+(\d+)\s+(?:[₹$]|rs\.?|x)?\s*(\d+(?:\.\d{1,2})?))?$/i
    );

    if (rowMatch) {
      const name = rowMatch[1].replace(/\s+/g, " ").trim();
      const unitPrice = Number.parseFloat(rowMatch[2]);
      let qty = rowMatch[3] ? Number.parseInt(rowMatch[3], 10) : 1;
      const lineTotal = rowMatch[4] ? Number.parseFloat(rowMatch[4]) : unitPrice;

      if (rowMatch[3] && unitPrice > 0 && Math.abs(unitPrice * qty - lineTotal) > 0.05) {
        const inferredQty = Math.round(lineTotal / unitPrice);
        if (inferredQty > 0 && Math.abs(unitPrice * inferredQty - lineTotal) <= 0.05) {
          qty = inferredQty;
        } else {
          needsReview = true;
        }
      }

      const key = `${name.toLowerCase()}|${qty}|${lineTotal}`;
      if (!seen.has(key) && name.length >= 2) {
        seen.add(key);
        items.push({ name, qty, price: lineTotal });
      }
    }
  }

  const itemsSum = Number(items.reduce((sum, item) => sum + item.price, 0).toFixed(2));

  if (
    subtotal === null ||
    (itemsSum > 0 && subtotal < itemsSum * 0.5) ||
    (itemsSum > 0 && subtotal > itemsSum * 2)
  ) {
    if (subtotal !== null && subtotal > itemsSum * 2) needsReview = true;
    subtotal = itemsSum;
  }

  if (total === null || total < subtotal) {
    total = Number((subtotal + (tax ?? 0)).toFixed(2));
  } else if (itemsSum > 0 && total > itemsSum * 2 + (tax ?? 0)) {
    total = Number((itemsSum + (tax ?? 0)).toFixed(2));
    needsReview = true;
  }

  return {
    s3Key: bucket ? key : null,
    ocrProvider: "tesseract",
    items,
    summary: { subtotal, tax, total, needsReview },
  };
}