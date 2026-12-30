import * as XLSX from 'xlsx';
import { parseCsvRows } from './zoomLink';

export interface ExcelSheetDefinition {
  name: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  textColumnIndexes?: number[];
  columnWidths?: number[];
}

/**
 * Membuat dan mengunduh berkas Microsoft Excel asli (.xlsx) dengan format teks aman
 * untuk kolom nomor WhatsApp (supaya tidak berubah menjadi 6.28E+12 di Excel).
 */
export function downloadExcelWorkbook(
  filename: string,
  sheets: ExcelSheetDefinition[]
): void {
  const workbook = XLSX.utils.book_new();

  sheets.forEach((sheetDef) => {
    const aoa: Array<Array<string | number>> = [sheetDef.headers, ...sheetDef.rows];
    const worksheet = XLSX.utils.aoa_to_sheet(aoa);

    // Format kolom tertentu (seperti Nomor WhatsApp) menjadi teks murni (@)
    if (sheetDef.textColumnIndexes && sheetDef.textColumnIndexes.length > 0) {
      const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
      for (let r = 1; r <= range.e.r; r++) {
        for (const colIdx of sheetDef.textColumnIndexes) {
          const cellRef = XLSX.utils.encode_cell({ r, c: colIdx });
          const cell = worksheet[cellRef];
          if (cell) {
            cell.t = 's';
            cell.v = String(cell.v ?? '');
            cell.z = '@';
          }
        }
      }
    }

    // Atur lebar kolom otomatis agar langsung rapi saat dibuka di Excel
    const colWidths = sheetDef.headers.map((header, colIdx) => {
      if (sheetDef.columnWidths && sheetDef.columnWidths[colIdx]) {
        return { wch: sheetDef.columnWidths[colIdx] };
      }
      let maxLen = String(header || '').length;
      sheetDef.rows.slice(0, 50).forEach((row) => {
        const len = String(row[colIdx] ?? '').length;
        if (len > maxLen) maxLen = len;
      });
      return { wch: Math.min(Math.max(maxLen + 4, 14), 48) };
    });
    worksheet['!cols'] = colWidths;

    const safeName = sheetDef.name.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Data';
    XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
  });

  const finalFilename = filename.toLowerCase().endsWith('.xlsx')
    ? filename
    : `${filename}.xlsx`;
  XLSX.writeFile(workbook, finalFilename);
}

/**
 * Membaca berkas Excel (.xlsx / .xls) maupun CSV menjadi array baris teks.
 */
export async function parseSpreadsheetFile(file: File): Promise<string[][]> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    return parseCsvRows(text);
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<Array<string | number | boolean | null | undefined>>(
    sheet,
    {
      header: 1,
      defval: '',
      raw: true,
    }
  );

  return rawMatrix
    .map((row) =>
      Array.isArray(row)
        ? row.map((cell) => {
            if (cell === null || cell === undefined) return '';
            if (typeof cell === 'number') {
              return Number.isFinite(cell) ? String(Math.trunc(cell) === cell ? cell : cell) : '';
            }
            return String(cell).trim();
          })
        : []
    )
    .filter((row) => row.some((cell) => cell !== ''));
}
