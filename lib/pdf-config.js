/**
 * Shared configuration, validation, filename sanitization, CDP PrintToPDF
 * parameter builder, and safe base64 stream merger for SinglePDF.
 */

export const DEFAULT_SETTINGS = Object.freeze({
  mediaMode: "screen", // "screen" | "print"
  paperSize: "A4", // "A4" | "Letter" | "continuous"
  orientation: "portrait", // "portrait" | "landscape"
  margins: "default", // "default" | "narrow" | "none"
  printBackground: true,
  loadLazyImages: true,
  unlockCopy: true,
  avoidPageBreakSplit: true,
});

const VALID_MEDIA_MODES = new Set(["screen", "print"]);
const VALID_PAPER_SIZES = new Set(["A4", "Letter", "continuous"]);
const VALID_ORIENTATIONS = new Set(["portrait", "landscape"]);
const VALID_MARGINS = new Set(["default", "narrow", "none"]);

const MARGIN_INCHES = Object.freeze({
  default: 0.4,
  narrow: 0.2,
  none: 0,
});

const PAPER_INCHES = Object.freeze({
  A4: { width: 8.27, height: 11.69 },
  Letter: { width: 8.5, height: 11 },
});

const BLOCKED_PROTOCOLS = [
  "chrome:",
  "edge:",
  "about:",
  "chrome-extension:",
  "devtools:",
  "view-source:",
  "javascript:",
];

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function normalizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    mediaMode: VALID_MEDIA_MODES.has(src.mediaMode)
      ? src.mediaMode
      : DEFAULT_SETTINGS.mediaMode,
    paperSize: VALID_PAPER_SIZES.has(src.paperSize)
      ? src.paperSize
      : DEFAULT_SETTINGS.paperSize,
    orientation: VALID_ORIENTATIONS.has(src.orientation)
      ? src.orientation
      : DEFAULT_SETTINGS.orientation,
    margins: VALID_MARGINS.has(src.margins)
      ? src.margins
      : DEFAULT_SETTINGS.margins,
    printBackground:
      typeof src.printBackground === "boolean"
        ? src.printBackground
        : DEFAULT_SETTINGS.printBackground,
    loadLazyImages:
      typeof src.loadLazyImages === "boolean"
        ? src.loadLazyImages
        : DEFAULT_SETTINGS.loadLazyImages,
    unlockCopy:
      typeof src.unlockCopy === "boolean"
        ? src.unlockCopy
        : DEFAULT_SETTINGS.unlockCopy,
    avoidPageBreakSplit:
      typeof src.avoidPageBreakSplit === "boolean"
        ? src.avoidPageBreakSplit
        : DEFAULT_SETTINGS.avoidPageBreakSplit,
  };
}

export function validateTabUrl(url) {
  if (!url || typeof url !== "string") {
    return {
      ok: false,
      reason: "Không đọc được địa chỉ trang hiện tại.",
    };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return {
      ok: false,
      reason: "Địa chỉ trang không hợp lệ để xuất PDF.",
    };
  }

  if (BLOCKED_PROTOCOLS.includes(parsed.protocol)) {
    return {
      ok: false,
      reason: "Chrome không cho phép extension xuất PDF trên trang hệ thống này.",
    };
  }

  if (
    parsed.hostname === "chromewebstore.google.com" ||
    (parsed.hostname === "chrome.google.com" &&
      parsed.pathname.startsWith("/webstore"))
  ) {
    return {
      ok: false,
      reason: "Chrome hạn chế extension chạy trên trang Chrome Web Store.",
    };
  }

  return { ok: true };
}

function formatDateLocal(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function sanitizeFilename(title, url, date = new Date()) {
  let base = typeof title === "string" ? title : "";
  base = base
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "");

  if (!base && typeof url === "string") {
    try {
      base = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      base = "";
    }
  }

  if (!base) {
    base = "webpage";
  }

  if (WINDOWS_RESERVED_NAMES.test(base)) {
    base = `${base}_page`;
  }

  if (base.length > 115) {
    base = base.slice(0, 115).trim().replace(/[.]+$/g, "");
  }

  return `${base} (${formatDateLocal(date)}).pdf`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundTo2(value) {
  return Math.round(value * 100) / 100;
}

export function computeUsablePageMetrics(rawSettings) {
  const settings = normalizeSettings(rawSettings);
  if (settings.paperSize === "continuous") {
    return { isPaginated: false, usableWidthPx: null, usableHeightPx: null };
  }

  const base = PAPER_INCHES[settings.paperSize] || PAPER_INCHES.A4;
  const margin = MARGIN_INCHES[settings.margins];
  const isLandscape = settings.orientation === "landscape";
  const pageWidthIn = isLandscape ? base.height : base.width;
  const pageHeightIn = isLandscape ? base.width : base.height;

  return {
    isPaginated: true,
    usableWidthPx: Math.max(200, Math.floor((pageWidthIn - margin * 2) * 96)),
    usableHeightPx: Math.max(200, Math.floor((pageHeightIn - margin * 2) * 96)),
  };
}

export function buildPrintToPdfParams(rawSettings, pageMetrics = null) {
  const settings = normalizeSettings(rawSettings);
  const margin = MARGIN_INCHES[settings.margins];

  let paperWidth = PAPER_INCHES.A4.width;
  let paperHeight = PAPER_INCHES.A4.height;
  let landscape = settings.orientation === "landscape";

  if (settings.paperSize === "Letter") {
    paperWidth = PAPER_INCHES.Letter.width;
    paperHeight = PAPER_INCHES.Letter.height;
  } else if (settings.paperSize === "continuous") {
    landscape = false;
    const pxWidth =
      pageMetrics && Number.isFinite(pageMetrics.width) && pageMetrics.width > 0
        ? pageMetrics.width
        : PAPER_INCHES.A4.width * 96;
    const pxHeight =
      pageMetrics && Number.isFinite(pageMetrics.height) && pageMetrics.height > 0
        ? pageMetrics.height + 24
        : PAPER_INCHES.A4.height * 96;

    paperWidth = roundTo2(clamp(pxWidth / 96 + margin * 2, 4, 24));
    paperHeight = roundTo2(clamp(pxHeight / 96 + margin * 2, 4, 200));
  }

  return {
    landscape,
    displayHeaderFooter: false,
    printBackground: settings.printBackground,
    scale: 1,
    paperWidth,
    paperHeight,
    marginTop: margin,
    marginBottom: margin,
    marginLeft: margin,
    marginRight: margin,
    preferCSSPageSize: false,
    transferMode: "ReturnAsStream",
  };
}

export function decodeBase64ToBytes(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeBytesToBase64(bytes) {
  // Encode in chunks that are multiples of 3 bytes (24576 = 3 * 8192)
  // so no intermediate base64 padding '=' is ever emitted.
  const CHUNK_SIZE = 24576;
  const parts = [];
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    const end = Math.min(offset + CHUNK_SIZE, bytes.length);
    let binary = "";
    for (let i = offset; i < end; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    parts.push(btoa(binary));
  }
  return parts.join("");
}

export function mergeBase64Chunks(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return "";
  }
  if (chunks.length === 1) {
    return chunks[0];
  }

  const decodedParts = chunks.filter(Boolean).map(decodeBase64ToBytes);
  let totalLength = 0;
  for (const part of decodedParts) {
    totalLength += part.length;
  }

  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const part of decodedParts) {
    merged.set(part, offset);
    offset += part.length;
  }

  return encodeBytesToBase64(merged);
}

export function formatDebuggerError(err) {
  const message =
    err && typeof err.message === "string"
      ? err.message
      : String(err || "Lỗi không xác định");

  if (/another debugger is already attached/i.test(message)) {
    return "Không thể xuất PDF khi DevTools (F12) đang mở trên tab này. Hãy đóng DevTools rồi thử lại.";
  }
  if (/cannot access a chrome:|cannot access contents of url|restricted/i.test(message)) {
    return "Chrome không cho phép extension xuất PDF trên trang hệ thống này.";
  }
  if (/detached|target closed|no tab with id/i.test(message)) {
    return "Quá trình xuất PDF đã bị hủy hoặc tab đã đóng giữa chừng.";
  }
  return `Không thể xuất PDF: ${message}`;
}
