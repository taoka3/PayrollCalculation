import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_STATE,
  calculatePayroll,
  formatYen,
  normalizeFullWidth,
  parseHourlyWage,
  parseTimeToHours,
} from '../utils/calculator.js';

test('normalizeFullWidth converts full-width digits and punctuation', () => {
  assert.equal(normalizeFullWidth('１，２５０．５円'), '1,250.5円');
  assert.equal(normalizeFullWidth('時給　１５００'), '時給 1500');
});

test('parseHourlyWage handles half-width, full-width, commas, currency, and ranges', () => {
  assert.equal(parseHourlyWage('1200'), 1200);
  assert.equal(parseHourlyWage('１２００'), 1200);
  assert.equal(parseHourlyWage('時給１，２５０円'), 1250);
  assert.equal(parseHourlyWage('¥1,500〜1,800'), 1500);
  assert.equal(parseHourlyWage('１，３５０．５円/時'), 1350.5);
  assert.equal(parseHourlyWage('交通費支給'), null);
  assert.equal(parseHourlyWage('0円'), null);
  assert.equal(parseHourlyWage(''), null);
});

test('parseTimeToHours converts HH:MM accurately', () => {
  assert.equal(parseTimeToHours('08:00'), 8);
  assert.equal(parseTimeToHours('07:30'), 7.5);
  assert.equal(parseTimeToHours('07:45'), 7.75);
  assert.equal(parseTimeToHours('00:00'), 0);
  assert.equal(parseTimeToHours('invalid'), 0);
});

test('calculatePayroll computes gross pay, deductions (% and yen), and net pay', () => {
  const result = calculatePayroll({
    ...DEFAULT_STATE,
    hourlyWage: 1500,
    dailyWorkTime: '07:30', // 7.5h
    workingDays: 20, // 150h -> basePay = 225,000
    overtimeTime: '10:00', // 10h * 1500 * 1.25 = 18,750
    overtimeRate: 1.25,
    commutingAllowance: 12000,
    otherAllowance: 5000,
    // grossPay = 225,000 + 18,750 + 17,000 = 260,750
    deductions: [
      { id: 'health', name: '健康保険料', mode: 'percent', value: 5.0 }, // 13,038
      { id: 'residentTax', name: '住民税', mode: 'yen', value: 10000 }, // 10,000
    ],
  });

  assert.equal(result.regularHours, 150);
  assert.equal(result.overtimeHours, 10);
  assert.equal(result.totalHours, 160);
  assert.equal(result.basePay, 225000);
  assert.equal(result.overtimePay, 18750);
  assert.equal(result.allowanceTotal, 17000);
  assert.equal(result.grossPay, 260750);
  assert.equal(result.deductionTotal, 23038);
  assert.equal(result.netPay, 260750 - 23038);
});

test('formatYen formats Japanese currency strings', () => {
  assert.equal(formatYen(260750), '260,750円');
  assert.equal(formatYen(0), '0円');
});
