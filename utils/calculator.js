/**
 * 時給パース・給与計算ユーティリティ
 * ブラウザ（ES Module）および Node.js テストの両方で利用可能
 */

export const DEFAULT_DEDUCTIONS = [
  { id: 'health', name: '健康保険料', mode: 'percent', value: 5.0, editableName: false },
  { id: 'pension', name: '厚生年金保険料', mode: 'percent', value: 9.15, editableName: false },
  { id: 'employment', name: '雇用保険料', mode: 'percent', value: 0.6, editableName: false },
  { id: 'incomeTax', name: '所得税（概算）', mode: 'percent', value: 3.0, editableName: false },
  { id: 'residentTax', name: '住民税', mode: 'yen', value: 0, editableName: false },
];

export const DEFAULT_STATE = {
  hourlyWage: 1200,
  dailyWorkTime: '08:00',
  workingDays: 20,
  overtimeTime: '00:00',
  overtimeRate: 1.25,
  commutingAllowance: 0,
  otherAllowance: 0,
  deductions: DEFAULT_DEDUCTIONS,
};

/**
 * 全角数字・記号を半角に変換する
 * @param {string} str
 * @returns {string}
 */
export function normalizeFullWidth(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ',')
    .replace(/．/g, '.')
    .replace(/　/g, ' ');
}

/**
 * 選択テキストから時給（数値）を抽出する（全角・カンマ・通貨記号対応）
 * 例: "時給１，２５０円" -> 1250, "1,500〜1,800円" -> 1500, "1200.5" -> 1200.5
 * @param {string} rawText
 * @returns {number | null}
 */
export function parseHourlyWage(rawText) {
  if (typeof rawText !== 'string') return null;
  const normalized = normalizeFullWidth(rawText).trim();
  if (!normalized) return null;

  // カンマ区切りまたは連続する数値（小数点含む）を最初にマッチしたもので抽出
  const match = normalized.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/);
  if (!match) return null;

  const numStr = match[0].replace(/,/g, '');
  const value = Number(numStr);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

/**
 * "HH:MM" 形式の時刻文字列を時間数（小数）に変換する
 * 例: "07:30" -> 7.5
 * @param {string} timeStr
 * @returns {number}
 */
export function parseTimeToHours(timeStr) {
  if (typeof timeStr !== 'string') return 0;
  const match = timeStr.trim().match(/^(\d{1,3}):(\d{2})$/);
  if (!match) return 0;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes >= 60) {
    return 0;
  }
  return hours + minutes / 60;
}

/**
 * 数値入力を安全に非負数へ変換する
 * @param {unknown} val
 * @param {number} fallback
 * @returns {number}
 */
function toSafeNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * 月給・手取りを計算する
 * @param {typeof DEFAULT_STATE} state
 */
export function calculatePayroll(state) {
  const hourlyWage = toSafeNumber(state.hourlyWage, 0);
  const dailyHours = parseTimeToHours(state.dailyWorkTime);
  const workingDays = toSafeNumber(state.workingDays, 0);
  const overtimeHours = parseTimeToHours(state.overtimeTime);
  const overtimeRate = toSafeNumber(state.overtimeRate, 1.25);
  const commutingAllowance = toSafeNumber(state.commutingAllowance, 0);
  const otherAllowance = toSafeNumber(state.otherAllowance, 0);

  const regularHours = dailyHours * workingDays;
  const totalHours = regularHours + overtimeHours;

  const basePay = Math.round(hourlyWage * regularHours);
  const overtimePay = Math.round(hourlyWage * overtimeRate * overtimeHours);
  const allowanceTotal = Math.round(commutingAllowance + otherAllowance);
  const grossPay = basePay + overtimePay + allowanceTotal;

  // 割合(%)控除の基準額（総支給額ベース）
  const deductions = Array.isArray(state.deductions) ? state.deductions : DEFAULT_DEDUCTIONS;
  const deductionDetails = deductions.map((item) => {
    const val = toSafeNumber(item.value, 0);
    const amount =
      item.mode === 'percent' ? Math.round((grossPay * val) / 100) : Math.round(val);
    return {
      ...item,
      amount,
    };
  });

  const deductionTotal = deductionDetails.reduce((sum, d) => sum + d.amount, 0);
  const netPay = grossPay - deductionTotal;

  return {
    regularHours,
    overtimeHours,
    totalHours,
    basePay,
    overtimePay,
    allowanceTotal,
    grossPay,
    deductionDetails,
    deductionTotal,
    netPay,
  };
}

/**
 * 日本円表示フォーマット
 * @param {number} amount
 * @returns {string}
 */
export function formatYen(amount) {
  const rounded = Math.round(Number(amount) || 0);
  return `${rounded.toLocaleString('ja-JP')}円`;
}
