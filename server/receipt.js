import { createWorker } from "tesseract.js";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const bucket = process.env.RECEIPT_BUCKET?.trim();
const s3 = new S3Client({
  // Use the same configured region as DynamoDB and the bucket, not a separate hard-coded region.
  region: process.env.AWS_REGION || "ap-south-1",
});

const SUMMARY_LINE = /\b(sub[\s-]*total|net amount|taxable amount|amount before tax|cgst|sgst|igst|gst|tax|vat|grand[\s-]*total|amount payable|total payable|net payable|bill total|total due|balance due|to pay)\b/i;
const IGNORE_LINE = /\b(invoice|table|date|mode|cash|card|upi|save paper|time|receipt|phone|mobile|thank you|garden restaurant|urban estate|jalandhar)\b/i;
const FEE_LINE = /\b(packaging(?:\s+charge)?|delivery(?:\s+(?:charge|fee))?|service charge|convenience fee|surcharge)\b/i;

function amountsIn(text) {
  const withoutPercentages = String(text || "")
    .replace(/\d+(?:[.,]\d+)?\s*%/g, " ")
    .replace(/(?:\bINR\b|\bRs\.?)/gi, " ")
    .replace(/[₹$]/g, " ")
    // Commas are thousands separators on Indian receipts (e.g. 1,23,456.50).
    .replace(/,/g, "");
  return [...withoutPercentages.matchAll(/\d+(?:\.\d{1,2})?/g)]
    .map((match) => Number.parseFloat(match[0]))
    .filter(Number.isFinite);
}

function amountForLabel(lines, index) {
  const onLine = amountsIn(lines[index]);
  if (onLine.length) return onLine.at(-1);
  const nextLine = lines[index + 1] || "";
  const onNextLine = amountsIn(nextLine);
  return onNextLine.length ? onNextLine.at(-1) : null;
}

function parseItemLine(rawLine) {
  const cleaned = String(rawLine)
    .replace(/^[\s|{}'`]+|[\s|{}]+$/g, "")
    .replace(/(?:\bINR\b|\bRs\.?)/gi, " ")
    .replace(/[₹$]/g, " ")
    .replace(/,/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Handle common restaurant columns: Item | Qty x Rate = Amount.
  const qtyRateRow = cleaned.match(
    /^(.*?)\s+(\d+)\s*[x×]\s*(\d+(?:\.\d{1,2})?)\s*=\s*(\d+(?:\.\d{1,2})?)\s*$/i
  );
  if (qtyRateRow) {
    const name = qtyRateRow[1].trim();
    const qty = Number(qtyRateRow[2]);
    const unitPrice = Number(qtyRateRow[3]);
    const lineTotal = Number(qtyRateRow[4]);
    if (!name || SUMMARY_LINE.test(name) || IGNORE_LINE.test(name) || FEE_LINE.test(name)) return null;
    return {
      item: { name, qty, price: Number(lineTotal.toFixed(2)) },
      uncertain: Math.abs(qty * unitPrice - lineTotal) > Math.max(0.1, lineTotal * 0.02),
    };
  }

  const row = cleaned.match(
    /^(.*?)\s+(\d+(?:\.\d{1,2})?)(?:\s+(\d+(?:\.\d{1,2})?))?(?:\s+(\d+(?:\.\d{1,2})?))?\s*$/
  );
  if (!row) return null;

  const name = row[1].replace(/\s*[x×]\s*$/i, "").trim();
  if (name.length < 2 || SUMMARY_LINE.test(name) || IGNORE_LINE.test(name) || FEE_LINE.test(name)) return null;

  const nums = [row[2], row[3], row[4]].filter((value) => value !== undefined).map(Number);
  let qty = 1;
  let unitPrice;
  let lineTotal;
  let uncertain = false;

  if (nums.length === 3) {
    [qty, unitPrice, lineTotal] = nums;
    if (!Number.isInteger(qty) || qty < 1 || qty > 100 || unitPrice < 0 || lineTotal < 0) return null;
    if (Math.abs(qty * unitPrice - lineTotal) > Math.max(0.1, lineTotal * 0.02)) uncertain = true;
  } else if (nums.length === 2) {
    const [first, second] = nums;
    if (Number.isInteger(first) && first >= 1 && first <= 100) {
      qty = first;
      lineTotal = second;
      unitPrice = lineTotal / qty;
    } else if (first > 0 && second >= first) {
      const inferredQty = Math.round(second / first);
      if (inferredQty >= 1 && Math.abs(first * inferredQty - second) <= Math.max(0.1, second * 0.02)) {
        qty = inferredQty;
        unitPrice = first;
        lineTotal = second;
      } else {
        qty = 1;
        unitPrice = second;
        lineTotal = second;
        uncertain = true;
      }
    } else {
      qty = 1;
      unitPrice = second;
      lineTotal = second;
      uncertain = true;
    }
  } else {
    unitPrice = nums[0];
    lineTotal = nums[0];
  }

  if (!Number.isFinite(lineTotal) || lineTotal < 0) return null;
  return {
    item: { name, qty, price: Number(lineTotal.toFixed(2)) },
    uncertain,
  };
}

export async function uploadAndScanReceipt({ roomCode, file }) {
  const ext = file.mimetype === "image/png" ? "png" : file.mimetype === "image/webp" ? "webp" : "jpg";
  const key = `receipts/${roomCode}/${Date.now()}.${ext}`;
  let s3Key = null;
  let storageWarning = null;

  if (bucket) {
    try {
      await s3.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }));
      s3Key = key;
    } catch (error) {
      console.warn("Receipt OCR succeeded, but S3 storage failed:", error?.name || error?.message);
      storageWarning = "The receipt was scanned but could not be saved to S3. Check the bucket region and upload permission.";
    }
  } else {
    storageWarning = "The receipt was scanned but not saved to S3 because RECEIPT_BUCKET is not set.";
  }

  let rawText = "";
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(file.buffer);
    rawText = data?.text || "";
  } finally {
    await worker.terminate();
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s|{}'`]+|[\s|{}]+$/g, "").trim())
    .filter(Boolean);
  const items = [];
  const reviewReasons = [];
  let subtotal = null;
  let explicitTaxTotal = null;
  let taxComponents = 0;
  let hasTaxComponent = false;
  let grandTotal = null;
  let regularTotal = null;
  let discount = 0;
  let roundOff = 0;
  const fees = new Map();
  let inItemsSection = false;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (/\bitem\b/i.test(line) && /\b(qty|quantity)\b/i.test(line)) {
      inItemsSection = true;
      continue;
    }
    const subtotalLabel = /\b(sub[\s-]*total|net amount|taxable amount|amount before tax)\b/i.test(line);
    const taxLabel = /\b(cgst|sgst|igst|gst|tax|vat)\b/i.test(line) && !/reverse charge|taxable value/i.test(line);
    const totalLabel = /\b(grand[\s-]*total|amount payable|total payable|net payable|bill total|total due|balance due|to pay)\b/i.test(line);
    const plainTotalLabel = /\btotal\b/i.test(line) && !subtotalLabel;

    if (subtotalLabel) {
      const value = amountForLabel(lines, index);
      if (value !== null) subtotal = value;
      inItemsSection = false;
      continue;
    }

    if (taxLabel) {
      const value = amountForLabel(lines, index);
      if (value !== null) {
        if (/\b(total tax|tax total)\b/i.test(line)) explicitTaxTotal = value;
        else {
          taxComponents += value;
          hasTaxComponent = true;
        }
      }
      continue;
    }

    if (/\b(discount|coupon|promo)\b/i.test(line)) {
      const value = amountForLabel(lines, index);
      if (value !== null) discount += value;
      inItemsSection = false;
      continue;
    }

    if (/\bround\s*off|rounding\b/i.test(line)) {
      const value = amountForLabel(lines, index);
      if (value !== null) roundOff += /[-−]\s*(?:₹|rs\.?\s*)?\d/i.test(line) ? -value : value;
      inItemsSection = false;
      continue;
    }

    if (totalLabel || plainTotalLabel) {
      if (/\b(qty|quantity|items?)\b/i.test(line) && !totalLabel) continue;
      const value = amountForLabel(lines, index);
      if (value !== null) {
        if (totalLabel) grandTotal = value;
        else regularTotal = value;
      }
      inItemsSection = false;
      continue;
    }

    if (FEE_LINE.test(line)) {
      const value = amountForLabel(lines, index);
      if (value !== null) fees.set(value, value);
      continue;
    }

    if (!inItemsSection || IGNORE_LINE.test(line)) continue;
    const parsed = parseItemLine(line);
    if (parsed) {
      items.push({ ...parsed.item, uncertain: parsed.uncertain });
      if (parsed.uncertain) reviewReasons.push(`Check the quantity or price for “${parsed.item.name}”.`);
    }
  }

  const tax = explicitTaxTotal ?? (hasTaxComponent ? Number(taxComponents.toFixed(2)) : null);
  const printedSubtotal = subtotal;
  let total = grandTotal ?? regularTotal;
  const feeTotal = Number([...fees.values()].reduce((sum, amount) => sum + amount, 0).toFixed(2));

  // OCR sometimes merges a stray digit into the subtotal. If it makes the
  // subtotal exceed the printed total, derive a reviewable estimate from total less fees/tax.
  const printedExpectedTotal = subtotal === null ? null : subtotal - discount + (tax ?? 0) + roundOff;
  if (
    subtotal !== null && total !== null && subtotal > total &&
    total >= feeTotal + (tax ?? 0) &&
    Math.abs(total - printedExpectedTotal) > Math.max(1, Math.abs(printedExpectedTotal) * 0.03)
  ) {
    subtotal = Number((total - feeTotal - (tax ?? 0) + discount - roundOff).toFixed(2));
    reviewReasons.push("The printed subtotal looked invalid, so an estimate was calculated from total minus detected fees and tax.");
  }

  for (const item of items) {
    if (total !== null && item.price > total) {
      item.uncertain = true;
      reviewReasons.push(`The detected price for “${item.name}” is higher than the receipt total. Check this OCR value.`);
    }
  }

  const itemsSubtotal = Number(items.reduce((sum, item) => sum + item.price, 0).toFixed(2));

  if (subtotal === null && items.length) {
    subtotal = itemsSubtotal;
    reviewReasons.push("The receipt subtotal label was not recognized; subtotal is estimated from detected item rows.");
  } else if (subtotal !== null && items.length) {
    const tolerance = Math.max(1, itemsSubtotal * 0.03);
    if (Math.abs(subtotal - itemsSubtotal) > tolerance) {
      reviewReasons.push("The printed subtotal does not match the detected item rows. Review the receipt values.");
    }
  }

  if (total === null && subtotal !== null) {
    total = Number((subtotal + (tax ?? 0)).toFixed(2));
    reviewReasons.push("The receipt total label was not recognized; total is estimated from subtotal and detected tax.");
  }
  if (total !== null && subtotal !== null && total < subtotal) {
    reviewReasons.push("The detected total is lower than the subtotal. Review the receipt total.");
  }
  if (total !== null && subtotal !== null) {
    const expectedTotal = subtotal - discount + (tax ?? 0) + roundOff;
    const tolerance = Math.max(1, expectedTotal * 0.03);
    if (Math.abs(total - expectedTotal) > tolerance) {
      reviewReasons.push("The printed total differs from subtotal plus detected tax. Check for discounts, extra charges, or an OCR error.");
    }
  }

  return {
    s3Key,
    storageWarning,
    ocrProvider: "tesseract",
    items,
    summary: {
      subtotal,
      printedSubtotal,
      itemsSubtotal,
      tax,
      total,
      needsReview: reviewReasons.length > 0,
      reviewReasons: [...new Set(reviewReasons)],
    },
  };
}
