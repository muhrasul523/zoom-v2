export interface WhatsAppValidationResult {
  valid: boolean;
  error: string | null;
}

export const WA_STRICT_REGEX = /^628\d{7,13}$/;

/**
 * Membersihkan input nomor WhatsApp secara ketat:
 * - Menghapus semua huruf, spasi, +, -, titik, dan simbol non-angka.
 * - Mengonversi awalan 08... atau 8... atau 0062... secara otomatis menjadi 628...
 * - Membatasi panjang maksimal 16 digit.
 */
export function sanitizeWhatsAppInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');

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
 * Validasi ketat format nomor WhatsApp 628... (10 hingga 16 digit angka murni).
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
      error: 'Hanya boleh angka murni tanpa spasi, tanda +, strip, atau huruf.',
    };
  }

  if (!value.startsWith('628')) {
    return {
      valid: false,
      error: 'Nomor WhatsApp wajib diawali 628 (contoh: 6281234567890).',
    };
  }

  if (value.length < 10) {
    return {
      valid: false,
      error: 'Nomor WhatsApp minimal 10 digit.',
    };
  }

  if (value.length > 16) {
    return {
      valid: false,
      error: 'Nomor WhatsApp maksimal 16 digit.',
    };
  }

  if (!WA_STRICT_REGEX.test(value)) {
    return {
      valid: false,
      error: 'Format nomor WhatsApp tidak valid. Gunakan format 628xxxxxxxxxx.',
    };
  }

  return {
    valid: true,
    error: null,
  };
}
