import { DEFAULT_STATE, parseHourlyWage } from './utils/calculator.js';

const STORAGE_KEY = 'payrollCalculatorState';
const MENU_ID = 'calculate-payroll-from-selection';

function registerContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: '「%s」から月給・手取りを計算',
      contexts: ['selection'],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  registerContextMenu();
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== MENU_ID) return;

  const wage = parseHourlyWage(info.selectionText || '');
  if (wage !== null) {
    const stored = await chrome.storage.local.get([STORAGE_KEY]);
    const currentState = stored?.[STORAGE_KEY]
      ? { ...structuredClone(DEFAULT_STATE), ...stored[STORAGE_KEY] }
      : structuredClone(DEFAULT_STATE);

    currentState.hourlyWage = wage;
    await chrome.storage.local.set({ [STORAGE_KEY]: currentState });
  }

  // ポップアップを開く（未対応環境ではコンパクトウィンドウで開く）
  try {
    await chrome.action.openPopup();
  } catch {
    chrome.windows.create({
      url: chrome.runtime.getURL('popup.html'),
      type: 'popup',
      width: 420,
      height: 640,
    });
  }
});
