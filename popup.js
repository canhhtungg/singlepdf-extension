import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  validateTabUrl,
} from "./lib/pdf-config.js";

const elements = {
  pageTitle: document.getElementById("pageTitle"),
  pageHost: document.getElementById("pageHost"),
  saveBtn: document.getElementById("saveBtn"),
  saveBtnLabel: document.getElementById("saveBtnLabel"),
  downloadIcon: document.getElementById("downloadIcon"),
  spinnerIcon: document.getElementById("spinnerIcon"),
  statusBox: document.getElementById("statusBox"),
  resetBtn: document.getElementById("resetBtn"),
  orientationSelect: document.getElementById("orientationSelect"),
  marginsSelect: document.getElementById("marginsSelect"),
  printBackgroundToggle: document.getElementById("printBackgroundToggle"),
  loadLazyImagesToggle: document.getElementById("loadLazyImagesToggle"),
  unlockCopyToggle: document.getElementById("unlockCopyToggle"),
  avoidPageBreakSplitToggle: document.getElementById("avoidPageBreakSplitToggle"),
  modKeyLabel: document.getElementById("modKeyLabel"),
  segButtons: Array.from(document.querySelectorAll(".seg-btn")),
};

let currentTab = null;
let currentSettings = { ...DEFAULT_SETTINGS };
let isPageSupported = true;
let isExporting = false;

function showStatus(kind, message) {
  if (!message) {
    elements.statusBox.className = "status hidden";
    elements.statusBox.textContent = "";
    return;
  }
  elements.statusBox.className = `status ${kind}`;
  elements.statusBox.textContent = message;
}

function setBusy(busy, label = "Lưu trang thành PDF") {
  isExporting = busy;
  elements.saveBtn.disabled = busy || !isPageSupported;
  elements.saveBtnLabel.textContent = busy ? label : "Lưu trang thành PDF";
  elements.downloadIcon.classList.toggle("hidden", busy);
  elements.spinnerIcon.classList.toggle("hidden", !busy);
}

function renderSettings() {
  for (const btn of elements.segButtons) {
    const key = btn.dataset.setting;
    const val = btn.dataset.value;
    const active = currentSettings[key] === val;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", String(active));
  }

  elements.orientationSelect.value = currentSettings.orientation;
  elements.orientationSelect.disabled = currentSettings.paperSize === "continuous";
  elements.marginsSelect.value = currentSettings.margins;
  elements.printBackgroundToggle.checked = currentSettings.printBackground;
  elements.loadLazyImagesToggle.checked = currentSettings.loadLazyImages;
  elements.unlockCopyToggle.checked = currentSettings.unlockCopy;
  elements.avoidPageBreakSplitToggle.checked = currentSettings.avoidPageBreakSplit;
  elements.avoidPageBreakSplitToggle.disabled = currentSettings.paperSize === "continuous";
}

async function persistSettings(partial) {
  currentSettings = normalizeSettings({ ...currentSettings, ...partial });
  renderSettings();
  await chrome.storage.sync.set(currentSettings);
}

function applyProgressPayload(payload) {
  if (!payload || !currentTab || payload.tabId !== currentTab.id) return;

  if (payload.phase === "preparing" || payload.phase === "rendering" || payload.phase === "downloading") {
    setBusy(true, payload.message || "Đang tạo PDF...");
    showStatus("info", payload.message);
  } else if (payload.phase === "done") {
    setBusy(false);
    showStatus("success", payload.message || "Đã tải xong file PDF!");
  } else if (payload.phase === "error") {
    setBusy(false);
    showStatus("error", payload.error || payload.message || "Đã xảy ra lỗi.");
  }
}

async function init() {
  if (elements.modKeyLabel && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)) {
    elements.modKeyLabel.textContent = "⌘";
  }

  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  currentSettings = normalizeSettings(stored);
  renderSettings();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab || null;

  if (!currentTab) {
    isPageSupported = false;
    elements.pageTitle.textContent = "Không tìm thấy tab đang mở";
    elements.pageHost.textContent = "";
    setBusy(false);
    showStatus("error", "Hãy mở một trang web rồi thử lại.");
    return;
  }

  elements.pageTitle.textContent = currentTab.title || "Trang chưa có tiêu đề";
  try {
    const parsed = new URL(currentTab.url || "");
    elements.pageHost.textContent = parsed.hostname || currentTab.url;
  } catch {
    elements.pageHost.textContent = currentTab.url || "";
  }

  const check = validateTabUrl(currentTab.url);
  isPageSupported = check.ok;
  if (!check.ok) {
    setBusy(false);
    showStatus("error", check.reason);
    return;
  }

  // Restore live status if an export is already running on this tab
  try {
    const res = await chrome.runtime.sendMessage({
      type: "GET_STATUS",
      tabId: currentTab.id,
    });
    if (res && res.isExporting && res.status) {
      applyProgressPayload(res.status);
    }
  } catch {
    // Service worker waking up; safe to ignore.
  }
}

for (const btn of elements.segButtons) {
  btn.addEventListener("click", () => {
    const key = btn.dataset.setting;
    const val = btn.dataset.value;
    persistSettings({ [key]: val });
  });
}

elements.orientationSelect.addEventListener("change", (e) => {
  persistSettings({ orientation: e.target.value });
});

elements.marginsSelect.addEventListener("change", (e) => {
  persistSettings({ margins: e.target.value });
});

elements.printBackgroundToggle.addEventListener("change", (e) => {
  persistSettings({ printBackground: e.target.checked });
});

elements.loadLazyImagesToggle.addEventListener("change", (e) => {
  persistSettings({ loadLazyImages: e.target.checked });
});

elements.unlockCopyToggle.addEventListener("change", (e) => {
  persistSettings({ unlockCopy: e.target.checked });
});

elements.avoidPageBreakSplitToggle.addEventListener("change", (e) => {
  persistSettings({ avoidPageBreakSplit: e.target.checked });
});

elements.resetBtn.addEventListener("click", async () => {
  await persistSettings({ ...DEFAULT_SETTINGS });
  if (isPageSupported && !isExporting) {
    showStatus("info", "Đã khôi phục cài đặt mặc định.");
  }
});

elements.saveBtn.addEventListener("click", async () => {
  if (!currentTab || !isPageSupported || isExporting) return;

  setBusy(true, "Đang chuẩn bị trang...");
  showStatus("info", "Đang chuẩn bị trang...");

  try {
    const result = await chrome.runtime.sendMessage({
      type: "EXPORT_PDF",
      tabId: currentTab.id,
      settings: currentSettings,
    });

    if (result && result.ok) {
      setBusy(false);
      showStatus("success", `Đã tải xong: ${result.filename}`);
    } else if (result && result.error) {
      setBusy(false);
      showStatus("error", result.error);
    }
  } catch (err) {
    setBusy(false);
    showStatus("error", `Không kết nối được với extension: ${err?.message || err}`);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message && message.type === "EXPORT_PROGRESS") {
    applyProgressPayload(message);
  }
});

init();
