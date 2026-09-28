import { convertSpreadsheetFile } from './convert.mjs';

try {
  const markdown = await convertSpreadsheetFile(process.argv[2]);
  process.send?.({ ok: true, markdown });
} catch (error) {
  process.send?.({ ok: false, code: error?.code || 'spreadsheet_parse_failed', message: error?.message || 'Excel 解析失败' });
}
