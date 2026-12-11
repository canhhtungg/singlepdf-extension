import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  validateTabUrl,
  sanitizeFilename,
  computeUsablePageMetrics,
  buildPrintToPdfParams,
  mergeBase64Chunks,
  formatDebuggerError,
} from "../lib/pdf-config.js";

test("normalizeSettings returns defaults and rejects invalid enum values", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(
    normalizeSettings({
      mediaMode: "invalid",
      paperSize: "continuous",
      orientation: "landscape",
      margins: "none",
      printBackground: false,
      loadLazyImages: "yes",
      unlockCopy: false,
    }),
    {
      mediaMode: "screen",
      paperSize: "continuous",
      orientation: "landscape",
      margins: "none",
      printBackground: false,
      loadLazyImages: true,
      unlockCopy: false,
      avoidPageBreakSplit: true,
    }
  );
});

test("validateTabUrl allows http/https/file and rejects restricted Chrome pages", () => {
  assert.equal(validateTabUrl("https://example.com/article").ok, true);
  assert.equal(validateTabUrl("http://localhost:3000/page").ok, true);
  assert.equal(validateTabUrl("file:///C:/docs/page.html").ok, true);

  for (const blocked of [
    "",
    "chrome://extensions/",
    "edge://settings/",
    "about:blank",
    "chrome-extension://abcdef/popup.html",
    "devtools://devtools/bundled/inspector.html",
    "view-source:https://example.com",
    "https://chromewebstore.google.com/detail/singlefile/mpiodijhokgodhhofbcjdecpffjipkle",
    "https://chrome.google.com/webstore/detail/singlefile/mpiodijhokgodhhofbcjdecpffjipkle",
  ]) {
    const res = validateTabUrl(blocked);
    assert.equal(res.ok, false, `Expected blocked for ${blocked}`);
    assert.ok(res.reason.length > 0);
  }
});

test("sanitizeFilename cleans illegal path chars, trailing dots, and reserved names", () => {
  const fixedDate = new Date("2026-12-11T10:00:00Z");

  assert.equal(
    sanitizeFilename('Hướng dẫn: A/B*C? "PDF" <Test> | 100%...', "https://example.com", fixedDate),
    "Hướng dẫn A B C PDF Test 100% (2026-12-11).pdf"
  );

  assert.equal(
    sanitizeFilename("   ", "https://docs.example.com/path", fixedDate),
    "docs.example.com (2026-12-11).pdf"
  );

  assert.equal(
    sanitizeFilename("CON", "https://example.com", fixedDate),
    "CON_page (2026-12-11).pdf"
  );

  const longTitle = "A".repeat(200);
  const longResult = sanitizeFilename(longTitle, "https://example.com", fixedDate);
  assert.ok(longResult.endsWith(" (2026-12-11).pdf"));
  assert.ok(longResult.length <= 140);
});

test("buildPrintToPdfParams computes A4, Letter, and continuous single-page dimensions", () => {
  const a4 = buildPrintToPdfParams({
    ...DEFAULT_SETTINGS,
    paperSize: "A4",
    orientation: "landscape",
    margins: "narrow",
    printBackground: true,
  });
  assert.equal(a4.paperWidth, 8.27);
  assert.equal(a4.paperHeight, 11.69);
  assert.equal(a4.landscape, true);
  assert.equal(a4.marginTop, 0.2);
  assert.equal(a4.marginBottom, 0.2);
  assert.equal(a4.marginLeft, 0.2);
  assert.equal(a4.marginRight, 0.2);
  assert.equal(a4.printBackground, true);
  assert.equal(a4.transferMode, "ReturnAsStream");

  const continuous = buildPrintToPdfParams(
    {
      ...DEFAULT_SETTINGS,
      paperSize: "continuous",
      orientation: "landscape",
      margins: "none",
    },
    { width: 1200, height: 4800 }
  );
  assert.equal(continuous.landscape, false);
  assert.equal(continuous.paperWidth, 12.5);
  assert.equal(continuous.paperHeight, 50.25);
  assert.equal(continuous.marginTop, 0);

  const clampedHuge = buildPrintToPdfParams(
    { ...DEFAULT_SETTINGS, paperSize: "continuous", margins: "none" },
    { width: 5000, height: 50000 }
  );
  assert.equal(clampedHuge.paperWidth, 24);
  assert.equal(clampedHuge.paperHeight, 200);
});

test("mergeBase64Chunks combines non-multiple-of-3 binary chunks without corruption", () => {
  const original = new Uint8Array(1000);
  for (let i = 0; i < original.length; i++) {
    original[i] = (i * 31 + 7) & 0xff;
  }

  // Split into awkward sizes (1, 2, 5, 7, 13...) that create '=' padding in intermediate base64 chunks
  const sliceSizes = [1, 2, 5, 7, 13, 19, 100, 251, 602];
  const chunks = [];
  let offset = 0;
  for (const size of sliceSizes) {
    const slice = original.subarray(offset, offset + size);
    chunks.push(Buffer.from(slice).toString("base64"));
    offset += size;
  }

  const mergedBase64 = mergeBase64Chunks(chunks);
  const decoded = Buffer.from(mergedBase64, "base64");
  assert.deepEqual(new Uint8Array(decoded), original);
});

test("computeUsablePageMetrics calculates printable A4/Letter pixels and skips continuous mode", () => {
  const a4Portrait = computeUsablePageMetrics({
    ...DEFAULT_SETTINGS,
    paperSize: "A4",
    orientation: "portrait",
    margins: "default",
  });
  assert.equal(a4Portrait.isPaginated, true);
  assert.equal(a4Portrait.usableWidthPx, Math.floor((8.27 - 0.8) * 96));
  assert.equal(a4Portrait.usableHeightPx, Math.floor((11.69 - 0.8) * 96));

  const a4Landscape = computeUsablePageMetrics({
    ...DEFAULT_SETTINGS,
    paperSize: "A4",
    orientation: "landscape",
    margins: "none",
  });
  assert.equal(a4Landscape.usableWidthPx, Math.floor(11.69 * 96));
  assert.equal(a4Landscape.usableHeightPx, Math.floor(8.27 * 96));

  const continuous = computeUsablePageMetrics({
    ...DEFAULT_SETTINGS,
    paperSize: "continuous",
  });
  assert.equal(continuous.isPaginated, false);
  assert.equal(continuous.usableHeightPx, null);
});

test("formatDebuggerError returns user-friendly Vietnamese messages", () => {
  assert.match(
    formatDebuggerError(new Error("Another debugger is already attached to the tab with id: 1")),
    /DevTools/i
  );
  assert.match(
    formatDebuggerError(new Error("Cannot access a chrome:// URL")),
    /trang hệ thống/i
  );
  assert.match(
    formatDebuggerError(new Error("Detached while handling command")),
    /đã bị hủy/i
  );
});
