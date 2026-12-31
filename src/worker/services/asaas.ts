// Shop da Cidade - Asaas Payment Gateway Integration Service (Hosted Card Checkout & Local QR Generation)
import QRCode from 'qrcode';
import { DatabaseAdapter } from '../db';
import { decryptSecret, getEnvVar } from './secrets';

export interface AsaasConfig {
  apiKey: string;
  environment: 'sandbox' | 'production';
  webhookToken?: string;
  defaultCommissionPercent: number;
  usingEnvKey?: boolean;
}

export interface AsaasCustomerInput {
  name: string;
  email: string;
  phone?: string;
  cpfCnpj?: string;
  postalCode?: string;
  address?: string;
  addressNumber?: string;
}

export interface AsaasSplitRule {
  walletId: string;
  fixedValue?: number;
  percentualValue?: number;
  description?: string;
}

export interface CreatePixChargeParams {
  orderId: string;
  amount: number;
  description: string;
  customer: AsaasCustomerInput;
  dueDate?: string;
  split?: AsaasSplitRule[];
}

export interface CreateCardChargeParams {
  orderId: string;
  amount: number;
  description: string;
  customer: AsaasCustomerInput;
  installments?: number;
  split?: AsaasSplitRule[];
  callbackUrl?: string;
}

export async function getAsaasConfig(db: DatabaseAdapter): Promise<AsaasConfig> {
  const [apiKeyRow, envRow, webhookTokenRow, commissionRow] = await Promise.all([
    db.prepare("SELECT value FROM platform_settings WHERE key = 'asaas_api_key'").first<{ value: string }>(),
    db.prepare("SELECT value FROM platform_settings WHERE key = 'asaas_environment'").first<{ value: string }>(),
    db.prepare("SELECT value FROM platform_settings WHERE key = 'asaas_webhook_token'").first<{ value: string }>(),
    db.prepare("SELECT value FROM platform_settings WHERE key = 'default_commission_rate'").first<{ value: string }>()
  ]);

  const envApiKey = getEnvVar('ASAAS_API_KEY').trim();
  const dbApiKey = (await decryptSecret(apiKeyRow?.value)).trim();
  const finalApiKey = envApiKey || dbApiKey || '';

  const envWebhook = getEnvVar('ASAAS_WEBHOOK_TOKEN').trim();
  const dbWebhook = (await decryptSecret(webhookTokenRow?.value)).trim();
  const finalWebhook = envWebhook || dbWebhook || '';

  const envMode = getEnvVar('ASAAS_ENVIRONMENT');
  const rawEnv = String(envMode || envRow?.value || 'sandbox')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .toLowerCase();

  let environment: 'sandbox' | 'production' =
    rawEnv === 'production' || rawEnv === 'prod' || rawEnv === 'producao' || rawEnv === 'produção'
      ? 'production'
      : 'sandbox';

  // Ensure the Asaas endpoint always matches the key's real environment prefix
  if (finalApiKey.startsWith('$aact_prod_')) {
    environment = 'production';
  } else if (finalApiKey.startsWith('$aact_hmlg_')) {
    environment = 'sandbox';
  }

  return {
    apiKey: finalApiKey,
    environment,
    webhookToken: finalWebhook,
    defaultCommissionPercent: commissionRow ? parseFloat(commissionRow.value) : 8.0,
    usingEnvKey: Boolean(envApiKey)
  };
}

export async function generateLocalPixQrDataUrl(pixPayload: string): Promise<string> {
  if (!pixPayload) return '';
  try {
    return await QRCode.toDataURL(pixPayload, { width: 260, margin: 1 });
  } catch {
    try {
      const svg = await QRCode.toString(pixPayload, { type: 'svg', width: 260, margin: 1 });
      if (svg) {
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      }
    } catch {
      // Ignore fallback failure
    }
    return '';
  }
}

export class AsaasService {
  private baseUrl: string;
  private apiKey: string;

  constructor(config: AsaasConfig) {
    this.apiKey = (config.apiKey || '').trim();
    this.baseUrl = config.environment === 'production'
      ? 'https://api.asaas.com/v3'
      : 'https://sandbox.asaas.com/api/v3';
  }

  private async request<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
    if (!this.apiKey) {
      throw new Error('Chave de API do Asaas não configurada no Painel Admin.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'ShopDaCidade/1.0',
      access_token: this.apiKey,
      ...((options.headers as any) || {})
    };

    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers
    });

    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const errorMsg = data?.errors?.[0]?.description || data?.message || `Erro Asaas HTTP ${res.status}`;
      throw new Error(errorMsg);
    }

    return data as T;
  }

  async getOrCreateCustomer(customer: AsaasCustomerInput): Promise<string> {
    if (!this.apiKey || this.apiKey.includes('test_simulated')) {
      return 'cus_simulated_' + crypto.randomUUID().slice(0, 8);
    }

    try {
      if (customer.email) {
        const search = await this.request<{ data: any[] }>(`/customers?email=${encodeURIComponent(customer.email)}`);
        if (search.data && search.data.length > 0) {
          const existing = search.data[0];
          const cleanDoc = customer.cpfCnpj ? customer.cpfCnpj.replace(/\D/g, '') : '';
          if (cleanDoc && !existing.cpfCnpj) {
            await this.request(`/customers/${existing.id}`, {
              method: 'PUT',
              body: JSON.stringify({
                name: customer.name || existing.name,
                cpfCnpj: cleanDoc,
                phone: customer.phone || existing.phone,
                mobilePhone: customer.phone || existing.mobilePhone
              })
            }).catch(() => {});
          }
          return existing.id;
        }
      }
    } catch {
      // Continue to create customer
    }

    const created = await this.request<{ id: string }>('/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        mobilePhone: customer.phone,
        cpfCnpj: customer.cpfCnpj ? customer.cpfCnpj.replace(/\D/g, '') : undefined,
        postalCode: customer.postalCode ? customer.postalCode.replace(/\D/g, '') : undefined,
        address: customer.address,
        addressNumber: customer.addressNumber,
        notificationDisabled: false
      })
    });

    return created.id;
  }

  // Create PIX Charge with locally rendered Data URL QR Code
  async createPixCharge(params: CreatePixChargeParams): Promise<{
    chargeId: string;
    status: string;
    value: number;
    pixCode: string;
    pixQrBase64?: string;
    invoiceUrl?: string;
    dueDate: string;
  }> {
    const today = new Date().toISOString().split('T')[0];
    const dueDate = params.dueDate || today;

    if (!this.apiKey || this.apiKey.includes('test_simulated')) {
      const simulatedPixCode = `00020126580014br.gov.bcb.pix0136${crypto.randomUUID()}520400005303986540${params.amount.toFixed(2)}5802BR5915SHOP DA CIDADE6017CANAA DOS CARAJAS62070503***6304ABCD`;
      const pixQrBase64 = await generateLocalPixQrDataUrl(simulatedPixCode);
      return {
        chargeId: 'pay_sim_' + crypto.randomUUID().slice(0, 8),
        status: 'PENDING',
        value: params.amount,
        pixCode: simulatedPixCode,
        pixQrBase64,
        dueDate
      };
    }

    const customerId = await this.getOrCreateCustomer(params.customer);

    const payload: any = {
      customer: customerId,
      billingType: 'PIX',
      value: params.amount,
      dueDate,
      description: params.description,
      externalReference: params.orderId,
      postalService: false
    };

    if (params.split && params.split.length > 0) {
      payload.split = params.split;
    }

    const charge = await this.request<any>('/payments', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    let pixCode = '';
    let pixQrBase64 = '';

    try {
      const qrRes = await this.request<{
        encodedImage: string;
        payload: string;
        expirationDate: string;
      }>(`/payments/${charge.id}/pixQrCode`);

      pixCode = qrRes.payload;
      pixQrBase64 = qrRes.encodedImage ? `data:image/png;base64,${qrRes.encodedImage.replace(/^data:image\/png;base64,/, '')}` : await generateLocalPixQrDataUrl(pixCode);
    } catch (e) {
      console.warn('Failed to fetch Asaas Pix QR Code:', e);
    }

    return {
      chargeId: charge.id,
      status: charge.status,
      value: charge.value,
      pixCode,
      pixQrBase64,
      invoiceUrl: charge.invoiceUrl,
      dueDate: charge.dueDate
    };
  }

  // Create Hosted Credit Card Charge (No raw PAN/CVV passes through our servers)
  async createCardCharge(params: CreateCardChargeParams): Promise<{
    chargeId: string;
    status: string;
    value: number;
    invoiceUrl?: string;
  }> {
    const today = new Date().toISOString().split('T')[0];

    if (!this.apiKey || this.apiKey.includes('test_simulated')) {
      return {
        chargeId: 'pay_card_sim_' + crypto.randomUUID().slice(0, 8),
        status: 'PENDING',
        value: params.amount,
        invoiceUrl: undefined
      };
    }

    const customerId = await this.getOrCreateCustomer(params.customer);

    const payload: any = {
      customer: customerId,
      billingType: 'CREDIT_CARD',
      value: params.amount,
      dueDate: today,
      description: params.description,
      externalReference: params.orderId,
      postalService: false
    };

    if (params.callbackUrl) {
      payload.callback = {
        successUrl: params.callbackUrl,
        autoRedirect: true
      };
    }

    if (params.installments && params.installments > 1) {
      payload.installmentCount = params.installments;
      payload.installmentValue = Number((params.amount / params.installments).toFixed(2));
    }

    if (params.split && params.split.length > 0) {
      payload.split = params.split;
    }

    const charge = await this.request<any>('/payments', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    return {
      chargeId: charge.id,
      status: charge.status,
      value: charge.value,
      invoiceUrl: charge.invoiceUrl
    };
  }

  async createServiceCommissionCharge(params: {
    serviceScheduleId: string;
    customerName: string;
    customerEmail?: string;
    customerPhone: string;
    serviceName: string;
    finalAmount: number;
    commissionPercent: number;
    providerName: string;
  }): Promise<{
    chargeId: string;
    commissionAmount: number;
    pixCode: string;
    pixQrBase64?: string;
  }> {
    const commissionAmount = Number(((params.finalAmount * params.commissionPercent) / 100).toFixed(2));
    const description = `Comissão de Serviço (${params.commissionPercent}%) - ${params.serviceName} em ${params.providerName}`;

    const res = await this.createPixCharge({
      orderId: `svc_${params.serviceScheduleId}`,
      amount: commissionAmount,
      description,
      customer: {
        name: params.customerName,
        email: params.customerEmail || 'atendimento@shopdacidade.com.br',
        phone: params.customerPhone
      }
    });

    return {
      chargeId: res.chargeId,
      commissionAmount,
      pixCode: res.pixCode,
      pixQrBase64: res.pixQrBase64
    };
  }

  async getCharge(chargeId: string): Promise<any> {
    if (!this.apiKey || this.apiKey.includes('test_simulated')) {
      return { id: chargeId, status: 'CONFIRMED', value: 100 };
    }
    return await this.request(`/payments/${chargeId}`);
  }
}
