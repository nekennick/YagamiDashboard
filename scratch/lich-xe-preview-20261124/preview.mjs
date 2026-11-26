import fs from 'node:fs/promises';
import { FileBlob, SpreadsheetFile } from '@oai/artifact-tool';

const root = 'D:/Github/YagamiDashboard/scratch/lich-xe-preview-20261124';
const workbook = await SpreadsheetFile.importXlsx(await FileBlob.load(`${root}/source.xlsx`));
const sheet = workbook.worksheets.getItem('CHUYẾN XE 🚚');
const values = sheet.getRange('B2:I31').values;
// Normalize stray whitespace in the in-memory preview only.
sheet.getRange('B2:I31').values = values.map(row => row.map(value => typeof value === 'string' ? value.trim() || null : value));
await fs.writeFile(`${root}/cao-lanh.json`, JSON.stringify(values, null, 2));
console.log(JSON.stringify(values[0].map((day, col) => ({day, count: values.slice(1).filter(row => String(row[col] ?? '').trim()).length})))) ;
const preview = await workbook.render({ sheetName: 'CHUYẾN XE 🚚', range: 'B1:I31', scale: 1.5, format: 'png' });
await fs.writeFile(`${root}/cao-lanh.png`, new Uint8Array(await preview.arrayBuffer()));
console.log('Preview saved.');
