import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import XLSX from 'xlsx';
import { convertPathToMarkdown, convertSpreadsheetInChild, validateSpreadsheetRange } from './convert.mjs';

test('spreadsheet dimensions are rejected before cells are allocated', () => {
  assert.throws(
    () => validateSpreadsheetRange({ s: { r: 0, c: 0 }, e: { r: 1048575, c: 16383 } }, '恶意工作表'),
    error => error.code === 'spreadsheet_too_large' && /恶意工作表/.test(error.message) && /1048576 行/.test(error.message) && /16384 列/.test(error.message),
  );
  assert.doesNotThrow(() => validateSpreadsheetRange({ s: { r: 0, c: 0 }, e: { r: 99, c: 9 } }, '正常工作表'));
  assert.throws(() => validateSpreadsheetRange({ s: { r: -1, c: 0 }, e: { r: 0, c: 0 } }, '坏范围'), error => error.code === 'spreadsheet_too_large');
});

test('small xlsx converts in a separate process', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'bid-sheet-test-'));
  try {
    const file = path.join(dir, '样表.xlsx');
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['名称', '金额'], ['项目', 42]]), '清单');
    await writeFile(file, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
    const { markdown, pid } = await convertSpreadsheetInChild(file);
    assert.notEqual(pid, process.pid);
    assert.match(markdown, /清单/);
    assert.match(markdown, /项目/);
    assert.match(markdown, /42/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('legacy xls remains readable after replacing the spreadsheet parser package', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'bid-xls-test-'));
  try {
    const file = path.join(dir, '样表.xls');
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['项目', '金额'], ['旧格式', 42]]), '清单');
    await writeFile(file, XLSX.write(workbook, { type: 'buffer', bookType: 'biff8' }));
    const markdown = await convertPathToMarkdown(file);
    assert.match(markdown, /旧格式/);
    assert.match(markdown, /42/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
