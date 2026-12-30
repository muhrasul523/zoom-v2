export interface WhatsAppValidationResult {
  valid: boolean;
  error: string | null;
}

export const WA_STRICT_REGEX = /^628\d{7,13}$/;

/**
 * Membersihkan nomor WhatsApp secara ketat:
 * - Menghapus semua huruf, spasi, +, -, titik, dan tanda baca lainnya.
 * - Mengubah awalan 08..., 8..., atau 0062... otomatis menjadi 628...
 * - Membatasi panjang maksimal 16 angka.
 */
export function sanitizeWhatsAppInput(raw: string): string {
  const cleanedRaw = String(raw || '').trim();
  // Tangani jika dari Excel terformat notasi ilmiah seperti 6.28123E+12
  let source = cleanedRaw;
  if (/^\d+[.,]\d+[eE]\+\d+$/.test(cleanedRaw)) {
    const normalizedNum = Number(cleanedRaw.replace(',', '.'));
    if (Number.isFinite(normalizedNum)) {
      source = normalizedNum.toFixed(0);
    }
  }

  let digits = source.replace(/\D/g, '');

  if (digits.startsWith('0062')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('08')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }

  return digits.slice(0, 16);
}

/**
 * Memeriksa kelengkapan nomor WhatsApp format 628... (10 hingga 16 angka).
 */
export function validateWhatsAppNumber(value: string): WhatsAppValidationResult {
  if (!value) {
    return {
      valid: false,
      error: 'Nomor WhatsApp wajib diisi.',
    };
  }

  if (/[^0-9]/.test(value)) {
    return {
      valid: false,
      error: 'Masukkan angka saja tanpa spasi, tanda +, strip, atau huruf.',
    };
  }

  if (!value.startsWith('628')) {
    return {
      valid: false,
      error: 'Nomor WhatsApp harus diawali 628 (contoh: 6281234567890).',
    };
  }

  if (value.length < 10) {
    return {
      valid: false,
      error: 'Nomor WhatsApp minimal 10 angka.',
    };
  }

  if (value.length > 16) {
    return {
      valid: false,
      error: 'Nomor WhatsApp maksimal 16 angka.',
    };
  }

  if (!WA_STRICT_REGEX.test(value)) {
    return {
      valid: false,
      error: 'Periksa kembali nomor WhatsApp Anda. Gunakan awalan 628.',
    };
  }

  return {
    valid: true,
    error: null,
  };
}
