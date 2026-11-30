// Shop Carajás - Frontend API Service & Formatting Utilities

export function getAuthToken(): string | null {
  return localStorage.getItem('shop_carajas_token');
}

export function setAuthToken(token: string | null) {
  if (token) {
    localStorage.setItem('shop_carajas_token', token);
  } else {
    localStorage.removeItem('shop_carajas_token');
  }
}

export async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  headers.set('Content-Type', 'application/json');

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(endpoint, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error || data?.message || `Erro na requisição: ${response.status}`);
  }

  return data as T;
}

export async function compressImageFile(
  file: File,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.85,
  preserveTransparency = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (e) => {
      const raw = e.target?.result as string;
      if (file.type === 'image/svg+xml') {
        resolve(raw);
        return;
      }
      const img = new window.Image();
      img.onerror = reject;
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth || h > maxHeight) {
          const ratio = Math.min(maxWidth / w, maxHeight / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const mime =
          preserveTransparency && file.type !== 'image/jpeg'
            ? 'image/png'
            : 'image/jpeg';
        resolve(canvas.toDataURL(mime, quality));
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadImageToServer(
  file: File,
  options: { folder?: string; maxWidth?: number; maxHeight?: number; quality?: number; preserveTransparency?: boolean } = {}
): Promise<string> {
  const dataUrl = await compressImageFile(
    file,
    options.maxWidth ?? 800,
    options.maxHeight ?? 800,
    options.quality ?? 0.85,
    options.preserveTransparency ?? false
  );
  const res = await apiRequest<{ success: boolean; url: string }>('/api/upload', {
    method: 'POST',
    body: JSON.stringify({
      dataUrl,
      folder: options.folder || 'general',
      filename: file.name
    })
  });
  return res.url;
}

// Format currency to Brazilian Real (R$)
export function formatBRL(value?: number | null): string {
  if (value === undefined || value === null || isNaN(value)) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value);
}

// Format dates according to Brazilian standards (America/Belem context)
export function formatDateBR(dateString?: string | null): string {
  if (!dateString) return '';
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Belem'
    }).format(d);
  } catch {
    return dateString;
  }
}

// Canaã dos Carajás Main Neighborhoods
export const CANAA_NEIGHBORHOODS = [
  'Centro',
  'Novo Horizonte',
  'Alto Bonito',
  'Bela Vista',
  'Parque dos Carajás',
  'Vale da Bênção',
  'Vale dos Sonhos',
  'Residencial Canaã',
  'São Ciro',
  'Jardim Europa',
  'Zona Rural'
];

// Standard Commerce Categories for Canaã dos Carajás
export const STORE_CATEGORIES = [
  'Restaurantes & Lanches',
  'Pizzarias & Hamburguerias',
  'Supermercado & Bebidas',
  'Construção & Reforma',
  'Eletrônicos & Informática',
  'Moda & Calçados',
  'Farmácia & Beleza',
  'Casa, Decoração & Móveis',
  'Auto & Moto Peças',
  'Pet Shop & Agro',
  'Papelaria & Presentes',
  'Outros Comércios'
];

