export interface ParsedOptionItem {
  label: string;
  zoomValue: string;
  raw: string;
}

/**
 * Mengurai format pilihan yang mendukung singkatan nama di Zoom:
 * - "DPW Aceh" -> tampil "DPW Aceh", di Zoom "DPW Aceh"
 * - "Sulawesi Selatan | SULSEL" -> tampil "Sulawesi Selatan", di Zoom "SULSEL"
 * - "{Sulawesi Selatan} {SULSEL}" -> tampil "Sulawesi Selatan", di Zoom "SULSEL"
 */
export function parseOptionEntry(rawEntry: string): ParsedOptionItem {
  const text = String(rawEntry || '').trim();
  const braceMatch = text.match(/^\{(.+?)\}\s*\{(.+?)\}$/);
  if (braceMatch) {
    return {
      label: braceMatch[1].trim(),
      zoomValue: braceMatch[2].trim(),
      raw: text,
    };
  }

  const pipeIdx = text.indexOf('|');
  if (pipeIdx !== -1) {
    const left = text.slice(0, pipeIdx).trim();
    const right = text.slice(pipeIdx + 1).trim();
    if (left && right) {
      return {
        label: left,
        zoomValue: right,
        raw: text,
      };
    }
  }

  return {
    label: text,
    zoomValue: text,
    raw: text,
  };
}

/**
 * Mengambil bagian tautan ruang Zoom dan kode sandi dari tautan lengkap
 * seperti: https://telkomsel.zoom.us/j/93256699072?pwd=HQxlO6ku9T4vWgLpo8vMQrJH08UYLo.1#success
 */
export function extractZoomLinkParts(fullUrl: string): {
  zoomBaseUrl: string;
  meetingId: string;
  pwd: string;
} | null {
  const trimmed = (fullUrl || '').trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const pwd = parsed.searchParams.get('pwd') || '';
    const pathParts = parsed.pathname.split('/').filter(Boolean);
    const jIdx = pathParts.indexOf('j');
    const meetingId = jIdx !== -1 && pathParts[jIdx + 1] ? pathParts[jIdx + 1] : '';
    const zoomBaseUrl = `${parsed.origin}${parsed.pathname}`;
    return {
      zoomBaseUrl,
      meetingId,
      pwd,
    };
  } catch {
    return null;
  }
}

/**
 * Menyusun nama tampilan Zoom dari format agenda (mendukung {{kode}} maupun {kode}).
 */
export function renderDisplayName(
  template: string,
  answers: Record<string, string>,
  waNumber: string
): string {
  const tpl = template?.trim() || '{{nama}}';

  const rendered = tpl
    .replace(/\{\{?\s*([a-zA-Z0-9_]+)\s*\}?\}/g, (_, key: string) => {
      if (key === 'wa_number') return waNumber;
      return (answers[key] || '').trim();
    })
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/\s+-\s+-/g, ' - ')
    .replace(/^\s*[-_/|·]+\s*/, '')
    .replace(/\s*[-_/|·]+\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return rendered || answers.nama || waNumber;
}

/**
 * Menyusun tautan masuk Zoom Telkomsel dengan nama otomatis:
 * https://telkomsel.zoom.us/j/93256699072?pwd=XXX&uname=DPW+Aceh+-+M+Hatta#success
 */
export function buildTelkomselZoomUrl(
  zoomBaseUrl: string,
  pwd: string,
  displayName: string
): string {
  const trimmedBase = (zoomBaseUrl || '').trim();
  if (!trimmedBase) return '';

  const hashIdx = trimmedBase.indexOf('#');
  const withoutHash = hashIdx === -1 ? trimmedBase : trimmedBase.slice(0, hashIdx);

  const qIdx = withoutHash.indexOf('?');
  const pathPart = qIdx === -1 ? withoutHash : withoutHash.slice(0, qIdx);
  const existingQuery = qIdx === -1 ? '' : withoutHash.slice(qIdx + 1);

  const params: Record<string, string> = {};
  if (existingQuery) {
    existingQuery.split('&').forEach((pair) => {
      if (!pair) return;
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) {
        params[decodeURIComponent(pair)] = '';
      } else {
        const k = decodeURIComponent(pair.slice(0, eqIdx));
        const v = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '));
        params[k] = v;
      }
    });
  }

  if (pwd && pwd.trim() !== '') {
    params.pwd = pwd.trim();
  }
  params.uname = displayName.trim();

  const orderedKeys: string[] = [];
  if (params.pwd !== undefined) orderedKeys.push('pwd');
  if (params.uname !== undefined) orderedKeys.push('uname');
  Object.keys(params).forEach((k) => {
    if (!orderedKeys.includes(k)) orderedKeys.push(k);
  });

  const queryString = orderedKeys
    .map((k) => {
      const encodedVal = encodeURIComponent(params[k]).replace(/%20/g, '+');
      return `${encodeURIComponent(k)}=${encodedVal}`;
    })
    .join('&');

  return `${pathPart}${queryString ? `?${queryString}` : ''}#success`;
}

/**
 * Mengubah waktu ke format tampilan Waktu Makassar (WITA) yang rapi.
 */
export function formatDateTimeID(isoString: string): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return `${formatted} WITA`;
}

/**
 * Membaca isi berkas CSV (dari Excel Indonesia bertanda titik koma ';' maupun koma ',').
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/)[0] || '';
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = semicolonCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
}

/**
 * Unduh berkas CSV UTF-8 BOM yang rapi dibuka di Microsoft Excel.
 */
export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const escapeCell = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];

  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
