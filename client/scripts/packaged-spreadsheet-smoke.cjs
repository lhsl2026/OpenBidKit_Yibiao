const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function main() {
  const asarPath = path.resolve(process.argv[2] || path.join(__dirname, '..', 'release', 'win-unpacked', 'resources', 'app.asar'));
  assert.ok(fs.existsSync(asarPath), `missing package: ${asarPath}`);
  const xlsx = require(path.join(asarPath, 'node_modules', 'xlsx'));
  const { convertPathToMarkdown } = await import(pathToFileURL(path.join(asarPath, 'electron', 'services', 'doc2markdown', 'convert.mjs')).href);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'yibiao-packaged-xlsx-'));
  try {
    for (const [extension, bookType] of [['xlsx', 'xlsx'], ['xls', 'biff8']]) {
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet([['Package Excel Check']]), 'Sheet1');
      const inputPath = path.join(directory, `sample.${extension}`);
      fs.writeFileSync(inputPath, xlsx.write(workbook, { type: 'buffer', bookType }));
      const markdown = await convertPathToMarkdown(inputPath);
      assert.match(markdown, /Package Excel Check/);
      console.log(`[packaged-spreadsheet-smoke] packaged Excel child process converted ${extension}`);
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

const timeout = setTimeout(() => {
  console.error('[packaged-spreadsheet-smoke] timed out');
  process.exit(1);
}, 30000);
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => clearTimeout(timeout));
