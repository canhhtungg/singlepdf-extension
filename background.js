import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  validateTabUrl,
  sanitizeFilename,
  computeUsablePageMetrics,
  buildPrintToPdfParams,
  mergeBase64Chunks,
  formatDebuggerError,
} from "./lib/pdf-config.js";

const CONTEXT_MENU_ID = "singlepdf-save-page";
const DEBUGGER_VERSION = "1.3";
const STREAM_CHUNK_SIZE = 786432; // 768 KB (multiple of 3 bytes)

const activeExports = new Set();
const tabStatuses = new Map();
const badgeTimers = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getSavedSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return normalizeSettings(stored);
}

function setBadge(tabId, text, color, autoClearMs = 0) {
  if (badgeTimers.has(tabId)) {
    clearTimeout(badgeTimers.get(tabId));
    badgeTimers.delete(tabId);
  }

  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  if (color) {
    chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  }

  if (autoClearMs > 0) {
    const timer = setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
      badgeTimers.delete(tabId);
    }, autoClearMs);
    badgeTimers.set(tabId, timer);
  }
}

function emitStatus(tabId, status) {
  const payload = {
    type: "EXPORT_PROGRESS",
    tabId,
    timestamp: Date.now(),
    ...status,
  };
  tabStatuses.set(tabId, payload);
  chrome.runtime.sendMessage(payload).catch(() => {
    // Popup is closed; ignore.
  });
}

async function prepareTabDom(tabId, settings) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content.js"],
  });

  const pageBox = computeUsablePageMetrics(settings);

  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: (opts) => window.__singlePdfAgent?.prepare(opts),
    args: [
      {
        loadLazyImages: settings.loadLazyImages,
        unlockCopy: settings.unlockCopy,
        printBackground: settings.printBackground,
        avoidPageBreakSplit: settings.avoidPageBreakSplit && pageBox.isPaginated,
        usableHeightPx: pageBox.usableHeightPx || 0,
        usableWidthPx: pageBox.usableWidthPx || 0,
      },
    ],
  });

  return results && results[0] ? results[0].result : null;
}

async function cleanupTabDom(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => window.__singlePdfAgent?.cleanup(),
    });
  } catch {
    // Tab may have navigated or closed.
  }
}

function collectChildFrames(frameTree, out = []) {
  if (!frameTree) return out;
  if (Array.isArray(frameTree.childFrames)) {
    for (const child of frameTree.childFrames) {
      if (child.frame) out.push(child.frame);
      collectChildFrames(child, out);
    }
  }
  return out;
}

async function flattenCrossOriginIframesViaCdp(tabId, blockedList, settings) {
  if (!Array.isArray(blockedList) || blockedList.length === 0) return;

  const pageBox = computeUsablePageMetrics(settings);
  if (!settings.avoidPageBreakSplit || !pageBox.isPaginated) return;

  let treeRes;
  try {
    treeRes = await chrome.debugger.sendCommand({ tabId }, "Page.getFrameTree");
  } catch {
    return;
  }

  const childFrames = collectChildFrames(treeRes?.frameTree);
  if (childFrames.length === 0) return;

  const extracted = [];
  for (const xo of blockedList) {
    const match = childFrames.find(
      (f) => f.url && (f.url === xo.src || f.url.split("#")[0] === xo.src.split("#")[0])
    );
    if (!match) continue;

    try {
      const world = await chrome.debugger.sendCommand(
        { tabId },
        "Page.createIsolatedWorld",
        { frameId: match.id, worldName: "singlepdf" }
      );
      if (!world || !world.executionContextId) continue;

      const evalRes = await chrome.debugger.sendCommand(
        { tabId },
        "Runtime.evaluate",
        {
          contextId: world.executionContextId,
          returnByValue: true,
          expression: `(() => {
            if (!document.body) return null;
            const textLen = (document.body.innerText || "").trim().length;
            const hasMedia = !!document.body.querySelector("img, svg, canvas, table");
            if (textLen < 30 && !hasMedia) return null;
            const cs = getComputedStyle(document.body);
            const stylesheets = [];
            if (document.head) {
              for (const node of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
                if (node.tagName === "STYLE") {
                  stylesheets.push({ type: "style", text: node.textContent || "" });
                } else {
                  const href = node.getAttribute("href");
                  if (href) {
                    try {
                      stylesheets.push({ type: "link", href: new URL(href, document.baseURI).href });
                    } catch {}
                  }
                }
              }
            }
            return {
              baseURI: document.baseURI,
              bodyHtml: document.body.innerHTML,
              bodyStyle: {
                fontFamily: cs.fontFamily,
                fontSize: cs.fontSize,
                lineHeight: cs.lineHeight,
                color: cs.color,
                backgroundColor: cs.backgroundColor,
                padding: cs.padding,
              },
              stylesheets,
            };
          })()`,
        }
      );

      const payload = evalRes?.result?.value;
      if (payload && payload.bodyHtml) {
        extracted.push({ id: xo.id, payload });
      }
    } catch {
      // Skip frames that cannot be evaluated.
    }
  }

  if (extracted.length > 0) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        func: (proxies, opts) => window.__singlePdfAgent?.mountCrossOriginProxies(proxies, opts),
        args: [
          extracted,
          {
            unlockCopy: settings.unlockCopy,
            printBackground: settings.printBackground,
            avoidPageBreakSplit: true,
            usableHeightPx: pageBox.usableHeightPx || 0,
            usableWidthPx: pageBox.usableWidthPx || 0,
          },
        ],
      });
      await sleep(150);
    } catch {
      // Ignore mounting failure; fall back to normal print.
    }
  }
}

async function readPdfStream(tabId, streamHandle) {
  const chunks = [];
  try {
    while (true) {
      const part = await chrome.debugger.sendCommand({ tabId }, "IO.read", {
        handle: streamHandle,
        size: STREAM_CHUNK_SIZE,
      });

      if (part.data) {
        if (part.base64Encoded) {
          chunks.push(part.data);
        } else {
          // Convert binary text chunk to base64 if Chrome ever returns non-base64
          chunks.push(btoa(part.data));
        }
      }

      if (part.eof) {
        break;
      }
    }
  } finally {
    try {
      await chrome.debugger.sendCommand({ tabId }, "IO.close", {
        handle: streamHandle,
      });
    } catch {
      // Ignore close failures on detached target.
    }
  }

  return mergeBase64Chunks(chunks);
}

async function exportTabToPdf(tab, rawSettings) {
  if (!tab || typeof tab.id !== "number") {
    return { ok: false, error: "Không tìm thấy tab đang mở." };
  }

  const tabId = tab.id;
  const urlCheck = validateTabUrl(tab.url);
  if (!urlCheck.ok) {
    setBadge(tabId, "!", "#DC2626", 3500);
    emitStatus(tabId, {
      phase: "error",
      message: urlCheck.reason,
      done: true,
      error: urlCheck.reason,
    });
    return { ok: false, error: urlCheck.reason };
  }

  if (activeExports.has(tabId)) {
    return { ok: false, error: "Đang xuất PDF cho tab này, vui lòng chờ..." };
  }

  const settings = normalizeSettings(rawSettings);
  activeExports.add(tabId);
  setBadge(tabId, "...", "#2563EB");

  let debuggerAttached = false;
  let mediaEmulated = false;
  let metricsOverridden = false;

  try {
    emitStatus(tabId, {
      phase: "preparing",
      message: settings.loadLazyImages
        ? "Đang chuẩn bị trang & tải ảnh..."
        : "Đang chuẩn bị trang...",
      done: false,
    });

    let pageMetrics = null;
    try {
      pageMetrics = await prepareTabDom(tabId, settings);
    } catch (prepErr) {
      // If scripting itself is blocked on a special page, fail clearly.
      if (/cannot access|restricted/i.test(String(prepErr?.message || prepErr))) {
        throw prepErr;
      }
    }

    emitStatus(tabId, {
      phase: "rendering",
      message: "Đang tạo file PDF...",
      done: false,
    });

    await chrome.debugger.attach({ tabId }, DEBUGGER_VERSION);
    debuggerAttached = true;

    if (pageMetrics?.blockedCrossOriginIframes?.length > 0) {
      await flattenCrossOriginIframesViaCdp(
        tabId,
        pageMetrics.blockedCrossOriginIframes,
        settings
      );
    }

    if (settings.mediaMode === "screen") {
      await chrome.debugger.sendCommand({ tabId }, "Emulation.setEmulatedMedia", {
        media: "screen",
      });
      mediaEmulated = true;
      await sleep(80);
    }

    const pageBox = computeUsablePageMetrics(settings);
    if (settings.avoidPageBreakSplit && pageBox.isPaginated && pageBox.usableWidthPx) {
      // Match the exact A4/Letter printable viewport width BEFORE rescanning CSS
      // so responsive rules like @media (max-width: 767px) are active and caught.
      try {
        await chrome.debugger.sendCommand(
          { tabId },
          "Emulation.setDeviceMetricsOverride",
          {
            width: pageBox.usableWidthPx,
            height: pageBox.usableHeightPx,
            deviceScaleFactor: 1,
            mobile: false,
          }
        );
        metricsOverridden = true;
        await sleep(80);
        await chrome.scripting.executeScript({
          target: { tabId },
          func: (opts) => window.__singlePdfAgent?.rescanPagination(opts),
          args: [
            {
              unlockCopy: settings.unlockCopy,
              printBackground: settings.printBackground,
              avoidPageBreakSplit: true,
              usableHeightPx: pageBox.usableHeightPx,
              usableWidthPx: pageBox.usableWidthPx,
            },
          ],
        });
        await sleep(60);
      } catch {
        // Proceed with printToPDF even if viewport override fails.
      }
    }

    const printParams = buildPrintToPdfParams(settings, pageMetrics);
    const pdfResult = await chrome.debugger.sendCommand(
      { tabId },
      "Page.printToPDF",
      printParams
    );

    let base64Pdf = "";
    if (pdfResult.stream) {
      base64Pdf = await readPdfStream(tabId, pdfResult.stream);
    } else if (pdfResult.data) {
      base64Pdf = pdfResult.data;
    }

    if (!base64Pdf) {
      throw new Error("Chrome không trả về dữ liệu PDF.");
    }

    emitStatus(tabId, {
      phase: "downloading",
      message: "Đang lưu file xuống máy...",
      done: false,
    });

    const filename = sanitizeFilename(tab.title, tab.url);
    await chrome.downloads.download({
      url: `data:application/pdf;base64,${base64Pdf}`,
      filename,
      saveAs: false,
      conflictAction: "uniquify",
    });

    setBadge(tabId, "✓", "#16A34A", 3500);
    emitStatus(tabId, {
      phase: "done",
      message: `Đã tải xong: ${filename}`,
      filename,
      done: true,
    });

    return { ok: true, filename };
  } catch (err) {
    const friendly = formatDebuggerError(err);
    setBadge(tabId, "!", "#DC2626", 4500);
    emitStatus(tabId, {
      phase: "error",
      message: friendly,
      done: true,
      error: friendly,
    });
    return { ok: false, error: friendly };
  } finally {
    if (debuggerAttached) {
      if (metricsOverridden) {
        try {
          await chrome.debugger.sendCommand(
            { tabId },
            "Emulation.clearDeviceMetricsOverride"
          );
        } catch {
          // Ignore if already detached.
        }
      }
      if (mediaEmulated) {
        try {
          await chrome.debugger.sendCommand(
            { tabId },
            "Emulation.setEmulatedMedia",
            { media: "" }
          );
        } catch {
          // Ignore if already detached.
        }
      }
      try {
        await chrome.debugger.detach({ tabId });
      } catch {
        // Ignore if already detached by user or tab close.
      }
    }

    await cleanupTabDom(tabId);
    activeExports.delete(tabId);
  }
}

function registerContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "Lưu trang này thành PDF (SinglePDF)",
      contexts: ["page", "frame", "selection", "link", "image"],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  registerContextMenu();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) return;
  const settings = await getSavedSettings();
  await exportTabToPdf(tab, settings);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "save-pdf") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const settings = await getSavedSettings();
  await exportTabToPdf(tab, settings);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabStatuses.delete(tabId);
  activeExports.delete(tabId);
  if (badgeTimers.has(tabId)) {
    clearTimeout(badgeTimers.get(tabId));
    badgeTimers.delete(tabId);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;

  if (message.type === "GET_STATUS") {
    const tabId = message.tabId;
    sendResponse({
      isExporting: activeExports.has(tabId),
      status: tabStatuses.get(tabId) || null,
    });
    return false;
  }

  if (message.type === "EXPORT_PDF") {
    (async () => {
      const settings = normalizeSettings(message.settings);
      await chrome.storage.sync.set(settings);

      let tab = null;
      if (typeof message.tabId === "number") {
        try {
          tab = await chrome.tabs.get(message.tabId);
        } catch {
          tab = null;
        }
      }
      if (!tab) {
        const [activeTab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        tab = activeTab || null;
      }

      const result = await exportTabToPdf(tab, settings);
      sendResponse(result);
    })();
    return true; // Keep message channel open for async response
  }

  return false;
});
