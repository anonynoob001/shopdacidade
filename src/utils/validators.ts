// Shop da Cidade - Client-side Validation & Input Mask Helpers

export function validatePasswordStrengthClient(password: string): { valid: boolean; error?: string; checks: { length: boolean; upper: boolean; lower: boolean; number: boolean } } {
  const pwd = String(password || '');
  const checks = {
    length: pwd.length >= 10,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    number: /[0-9]/.test(pwd)
  };
  if (!checks.length) return { valid: false, error: 'Mínimo de 10 caracteres.', checks };
  if (!checks.upper) return { valid: false, error: 'Inclua pelo menos 1 letra maiúscula.', checks };
  if (!checks.lower) return { valid: false, error: 'Inclua pelo menos 1 letra minúscula.', checks };
  if (!checks.number) return { valid: false, error: 'Inclua pelo menos 1 número.', checks };
  return { valid: true, checks };
}

export function maskPhoneBRInput(value: string): string {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function isValidPhoneBRClient(phone: string): boolean {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length !== 10 && digits.length !== 11) return false;
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  if (digits.length === 11 && digits[2] !== '9') return false;
  return true;
}

export function maskCpfCnpjInput(value: string): string {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export function isValidCPFClient(raw: string): boolean {
  const cpf = String(raw || '').replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  if (rev !== Number(cpf[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  return rev === Number(cpf[10]);
}

export function isValidCNPJClient(raw: string): boolean {
  const cnpj = String(raw || '').replace(/\D/g, '');
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (base: string, weights: number[]) => {
    let total = 0;
    for (let i = 0; i < weights.length; i++) total += Number(base[i]) * weights[i];
    const mod = total % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  if (calc(cnpj, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) !== Number(cnpj[12])) return false;
  return calc(cnpj, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(cnpj[13]);
}

export function isValidCpfOrCnpjClient(raw: string): boolean {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 11) return isValidCPFClient(digits);
  if (digits.length === 14) return isValidCNPJClient(digits);
  return false;
}

export function formatPhoneBRDisplay(raw?: string | null): string {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return String(raw).trim();
}
