import {
  DEFAULT_DEDUCTIONS,
  DEFAULT_STATE,
  calculatePayroll,
  formatYen,
  parseHourlyWage,
} from './utils/calculator.js';

const STORAGE_KEY = 'payrollCalculatorState';

let state = structuredClone(DEFAULT_STATE);
let saveTimer = null;

// DOM 要素
const els = {
  netPay: document.getElementById('net-pay'),
  grossPay: document.getElementById('gross-pay'),
  deductionTotal: document.getElementById('deduction-total'),
  totalHours: document.getElementById('total-hours'),
  basePay: document.getElementById('base-pay'),
  overtimePay: document.getElementById('overtime-pay'),
  allowanceTotal: document.getElementById('allowance-total'),
  selectionBanner: document.getElementById('selection-banner'),
  saveStatus: document.getElementById('save-status'),

  hourlyWage: document.getElementById('hourly-wage'),
  dailyWorkTime: document.getElementById('daily-work-time'),
  workingDays: document.getElementById('working-days'),
  overtimeTime: document.getElementById('overtime-time'),
  overtimeRate: document.getElementById('overtime-rate'),
  commutingAllowance: document.getElementById('commuting-allowance'),
  otherAllowance: document.getElementById('other-allowance'),

  deductionList: document.getElementById('deduction-list'),
  btnAddDeduction: document.getElementById('btn-add-deduction'),
  btnResetDeductions: document.getElementById('btn-reset-deductions'),
  btnFetchSelection: document.getElementById('btn-fetch-selection'),
};

function showBanner(message) {
  if (!message) {
    els.selectionBanner.classList.add('hidden');
    els.selectionBanner.textContent = '';
    return;
  }
  els.selectionBanner.textContent = message;
  els.selectionBanner.classList.remove('hidden');
}

function scheduleSave() {
  els.saveStatus.textContent = '保存中...';
  els.saveStatus.classList.remove('saved');

  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.set({ [STORAGE_KEY]: state }, () => {
        els.saveStatus.textContent = '保存しました';
        els.saveStatus.classList.add('saved');
      });
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      els.saveStatus.textContent = '保存しました';
      els.saveStatus.classList.add('saved');
    }
  }, 150);
}

function loadState() {
  return new Promise((resolve) => {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.get([STORAGE_KEY], (result) => {
        const saved = result?.[STORAGE_KEY];
        resolve(saved ? mergeState(saved) : structuredClone(DEFAULT_STATE));
      });
    } else {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        resolve(raw ? mergeState(JSON.parse(raw)) : structuredClone(DEFAULT_STATE));
      } catch {
        resolve(structuredClone(DEFAULT_STATE));
      }
    }
  });
}

function mergeState(saved) {
  return {
    ...structuredClone(DEFAULT_STATE),
    ...saved,
    deductions:
      Array.isArray(saved.deductions) && saved.deductions.length > 0
        ? saved.deductions
        : structuredClone(DEFAULT_DEDUCTIONS),
  };
}

/**
 * アクティブタブの選択テキストを取得する
 */
async function getSelectedTextFromActiveTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
    return null;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || /^(chrome|edge|about|chrome-extension):/.test(tab.url)) {
      return null;
    }
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection()?.toString() || '',
    });
    return results?.[0]?.result?.trim() || null;
  } catch {
    return null;
  }
}

async function applyPageSelection({ notifyIfEmpty = false } = {}) {
  const selectedText = await getSelectedTextFromActiveTab();
  if (!selectedText) {
    if (notifyIfEmpty) {
      showBanner('ページ内で時給の数値を選択してから押してください。');
    }
    return false;
  }

  const wage = parseHourlyWage(selectedText);
  if (wage === null) {
    if (notifyIfEmpty) {
      showBanner(`選択テキスト「${selectedText.slice(0, 20)}」から数値を読み取れませんでした。`);
    }
    return false;
  }

  state.hourlyWage = wage;
  els.hourlyWage.value = String(wage);
  showBanner(`ページ選択テキストから時給 ${formatYen(wage)} を読み込みました`);
  recalculateAndRender({ rebuildDeductions: false });
  scheduleSave();
  return true;
}

function syncInputsFromState() {
  els.hourlyWage.value = String(state.hourlyWage ?? '');
  els.dailyWorkTime.value = state.dailyWorkTime || '08:00';
  els.workingDays.value = String(state.workingDays ?? 20);
  els.overtimeTime.value = state.overtimeTime || '00:00';
  els.overtimeRate.value = String(state.overtimeRate ?? 1.25);
  els.commutingAllowance.value = String(state.commutingAllowance ?? 0);
  els.otherAllowance.value = String(state.otherAllowance ?? 0);
}

function renderDeductionRows() {
  els.deductionList.innerHTML = '';

  state.deductions.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'deduction-row';
    row.dataset.id = item.id;

    // 項目名＋計算額
    const nameWrap = document.createElement('div');
    nameWrap.className = 'deduction-name-wrap';

    if (item.editableName) {
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'deduction-name-input';
      nameInput.value = item.name;
      nameInput.placeholder = '控除名';
      nameInput.addEventListener('input', (e) => {
        state.deductions[index].name = e.target.value;
        scheduleSave();
      });
      nameWrap.appendChild(nameInput);
    } else {
      const nameLabel = document.createElement('span');
      nameLabel.className = 'deduction-name';
      nameLabel.textContent = item.name;
      nameWrap.appendChild(nameLabel);
    }

    const calcAmountEl = document.createElement('span');
    calcAmountEl.className = 'deduction-calc-amount';
    calcAmountEl.dataset.calcId = item.id;
    nameWrap.appendChild(calcAmountEl);

    // 数値入力
    const valInput = document.createElement('input');
    valInput.type = 'number';
    valInput.className = 'deduction-value-input';
    valInput.min = '0';
    valInput.step = item.mode === 'percent' ? '0.05' : '100';
    valInput.value = String(item.value);
    valInput.addEventListener('input', (e) => {
      const num = Number(e.target.value);
      state.deductions[index].value = Number.isFinite(num) && num >= 0 ? num : 0;
      recalculateAndRender({ rebuildDeductions: false });
      scheduleSave();
    });

    // 単位切替ボタン（% / 円）
    const modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = 'mode-toggle';
    modeBtn.textContent = item.mode === 'percent' ? '%' : '円';
    modeBtn.title = 'クリックして「%」と「円」を切り替え';
    modeBtn.addEventListener('click', () => {
      const current = state.deductions[index];
      if (current.mode === 'percent') {
        // % -> 円 に切替時は現在の計算済み金額をそのまま引き継ぐ
        const currentResult = calculatePayroll(state);
        const detail = currentResult.deductionDetails.find((d) => d.id === current.id);
        current.mode = 'yen';
        current.value = detail ? detail.amount : 0;
      } else {
        current.mode = 'percent';
        current.value = 0;
      }
      recalculateAndRender({ rebuildDeductions: true });
      scheduleSave();
    });

    // 削除ボタン
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = item.editableName ? 'btn-remove' : 'btn-remove placeholder';
    removeBtn.textContent = '×';
    removeBtn.title = 'この控除項目を削除';
    if (item.editableName) {
      removeBtn.addEventListener('click', () => {
        state.deductions.splice(index, 1);
        recalculateAndRender({ rebuildDeductions: true });
        scheduleSave();
      });
    }

    row.append(nameWrap, valInput, modeBtn, removeBtn);
    els.deductionList.appendChild(row);
  });
}

function recalculateAndRender({ rebuildDeductions = false } = {}) {
  if (rebuildDeductions) {
    renderDeductionRows();
  }

  const result = calculatePayroll(state);

  els.netPay.textContent = formatYen(result.netPay);
  els.grossPay.textContent = formatYen(result.grossPay);
  els.deductionTotal.textContent = `-${formatYen(result.deductionTotal)}`;
  els.totalHours.textContent = `${Number(result.totalHours.toFixed(2))}時間`;
  els.basePay.textContent = formatYen(result.basePay);
  els.overtimePay.textContent = formatYen(result.overtimePay);
  els.allowanceTotal.textContent = formatYen(result.allowanceTotal);

  result.deductionDetails.forEach((detail) => {
    const el = els.deductionList.querySelector(`[data-calc-id="${detail.id}"]`);
    if (el) {
      el.textContent = `-${formatYen(detail.amount)}`;
    }
  });
}

function bindEvents() {
  // 時給入力（全角・カンマ・記号もリアルタイムで解釈）
  els.hourlyWage.addEventListener('input', (e) => {
    const parsed = parseHourlyWage(e.target.value);
    state.hourlyWage = parsed ?? 0;
    recalculateAndRender({ rebuildDeductions: false });
    scheduleSave();
  });

  // 労働時間 (time)
  els.dailyWorkTime.addEventListener('input', (e) => {
    state.dailyWorkTime = e.target.value || '00:00';
    recalculateAndRender({ rebuildDeductions: false });
    scheduleSave();
  });

  // 勤務日数
  els.workingDays.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    state.workingDays = Number.isFinite(num) && num >= 0 ? num : 0;
    recalculateAndRender({ rebuildDeductions: false });
    scheduleSave();
  });

  // 残業時間 (time)
  els.overtimeTime.addEventListener('input', (e) => {
    state.overtimeTime = e.target.value || '00:00';
    recalculateAndRender({ rebuildDeductions: false });
    scheduleSave();
  });

  // 残業割増率
  els.overtimeRate.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    state.overtimeRate = Number.isFinite(num) && num >= 0 ? num : 1.25;
    recalculateAndRender({ rebuildDeductions: false });
    scheduleSave();
  });

  // 通勤手当
  els.commutingAllowance.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    state.commutingAllowance = Number.isFinite(num) && num >= 0 ? num : 0;
    recalculateAndRender({ rebuildDeductions: false });
    scheduleSave();
  });

  // その他手当
  els.otherAllowance.addEventListener('input', (e) => {
    const num = Number(e.target.value);
    state.otherAllowance = Number.isFinite(num) && num >= 0 ? num : 0;
    recalculateAndRender({ rebuildDeductions: false });
    scheduleSave();
  });

  // 控除項目の追加
  els.btnAddDeduction.addEventListener('click', () => {
    state.deductions.push({
      id: `custom_${Date.now()}`,
      name: 'その他控除',
      mode: 'yen',
      value: 0,
      editableName: true,
    });
    recalculateAndRender({ rebuildDeductions: true });
    scheduleSave();
  });

  // 控除を初期値に戻す
  els.btnResetDeductions.addEventListener('click', () => {
    state.deductions = structuredClone(DEFAULT_DEDUCTIONS);
    recalculateAndRender({ rebuildDeductions: true });
    scheduleSave();
  });

  // 選択テキストから再取得
  els.btnFetchSelection.addEventListener('click', () => {
    applyPageSelection({ notifyIfEmpty: true });
  });
}

async function init() {
  state = await loadState();
  syncInputsFromState();
  bindEvents();
  recalculateAndRender({ rebuildDeductions: true });

  // ポップアップを開いた時点でページ内に選択テキストがあれば自動反映
  await applyPageSelection({ notifyIfEmpty: false });
}

init();
