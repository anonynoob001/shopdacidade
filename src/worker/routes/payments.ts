// Shop da Cidade - Payment Routes (2FA-Protected Admin Config, Hosted Card Checkout, Hardened Webhook)
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { AsaasService, AsaasSplitRule, getAsaasConfig } from '../services/asaas';
import {
  constantTimeEqual,
  encryptSecret,
  hasMasterSecretKeyConfigured,
  isMaskedPlaceholder,
  maskSecret
} from '../services/secrets';
import { ORDER_COOKIE_PREFIX } from '../utils/httpSecurity';
import { isValidCpfOrCnpj, normalizeDigits } from '../utils/security';
import { activateSubscriptionRecord } from './subscriptions';

export async function handlePaymentsRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, body, headers, user } = req;

  // 1. GET /api/payments/config (Admin + 2FA only)
  if (method === 'GET' && path === '/api/payments/config') {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) {
      if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
        return { status: 403, data: { error: 'Acesso restrito ao Painel Central da Administração.' } };
      }
      return check.response;
    }

    const config = await getAsaasConfig(db);
    return {
      status: 200,
      data: {
        isConfigured: !!config.apiKey && config.apiKey.length > 10,
        environment: config.environment,
        hasWebhookToken: !!config.webhookToken,
        webhookTokenMasked: config.webhookToken ? maskSecret(config.webhookToken) : '',
        defaultCommissionPercent: config.defaultCommissionPercent,
        apiKeyMasked: config.apiKey ? maskSecret(config.apiKey) : '',
        usingEnvKey: Boolean(config.usingEnvKey),
        hasEncryptionKey: hasMasterSecretKeyConfigured(),
        webhookUrl: '/api/payments/webhook'
      }
    };
  }

  // 2. POST /api/payments/config (Admin + 2FA only)
  if (method === 'POST' && path === '/api/payments/config') {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) return check.response;

    const { apiKey, environment = 'sandbox', webhookToken, defaultCommissionPercent } = body || {};
    const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    const cleanWebhook = typeof webhookToken === 'string' ? webhookToken.trim() : '';
    const wantsToSaveSecret =
      Boolean(cleanKey && !isMaskedPlaceholder(cleanKey)) ||
      Boolean(cleanWebhook && !isMaskedPlaceholder(cleanWebhook));

    if (wantsToSaveSecret && !hasMasterSecretKeyConfigured()) {
      return {
        status: 400,
        data: {
          error:
            'Chave mestra de criptografia (SECRETS_ENCRYPTION_KEY) não configurada no servidor. Na Cloudflare Pages, vá em Configurações > Variáveis de ambiente, crie a variável secreta SECRETS_ENCRYPTION_KEY (ou defina ASAAS_API_KEY diretamente lá) e faça um novo deploy.'
        }
      };
    }

    try {
      if (cleanKey && !isMaskedPlaceholder(cleanKey)) {
        const encryptedKey = await encryptSecret(cleanKey);
        await db
          .prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('asaas_api_key', ?, CURRENT_TIMESTAMP)")
          .bind(encryptedKey)
          .run();
      }
      if (environment !== undefined) {
        await db
          .prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('asaas_environment', ?, CURRENT_TIMESTAMP)")
          .bind(environment === 'production' ? 'production' : 'sandbox')
          .run();
      }
      if (cleanWebhook && !isMaskedPlaceholder(cleanWebhook)) {
        const encryptedWebhook = await encryptSecret(cleanWebhook);
        await db
          .prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('asaas_webhook_token', ?, CURRENT_TIMESTAMP)")
          .bind(encryptedWebhook)
          .run();
      }
      if (defaultCommissionPercent !== undefined && !Number.isNaN(Number(defaultCommissionPercent))) {
        await db
          .prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('default_commission_rate', ?, CURRENT_TIMESTAMP)")
          .bind(String(Math.max(0, Number(defaultCommissionPercent))))
          .run();
      }

      const refreshed = await getAsaasConfig(db);
      return {
        status: 200,
        data: {
          success: true,
          isConfigured: !!refreshed.apiKey && refreshed.apiKey.length > 10,
          apiKeyMasked: refreshed.apiKey ? maskSecret(refreshed.apiKey) : '',
          hasWebhookToken: !!refreshed.webhookToken,
          webhookTokenMasked: refreshed.webhookToken ? maskSecret(refreshed.webhookToken) : '',
          usingEnvKey: Boolean(refreshed.usingEnvKey),
          hasEncryptionKey: hasMasterSecretKeyConfigured(),
          message: 'Configurações do Asaas salvas com criptografia no servidor!'
        }
      };
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('SECRETS_ENCRYPTION_KEY')) {
        return { status: 400, data: { error: msg } };
      }
      console.error('[Payments Config] Error saving Asaas settings:', err);
      return {
        status: 500,
        data: {
          error: 'Não foi possível gravar as configurações do Asaas no banco de dados. Verifique se o banco D1 está vinculado e atualizado.'
        }
      };
    }
  }

  const computeOrderSplitRules = async (orderId: string): Promise<AsaasSplitRule[]> => {
    const splitSetting = await db.prepare("SELECT value FROM platform_settings WHERE key = 'asaas_split_enabled'").first<{ value: string }>();
    if (splitSetting?.value !== '1') {
      return [];
    }

    const subOrders = await db
      .prepare(`
        SELECT so.store_net_amount, so.delivery_fee, s.name as store_name, s.asaas_wallet_id
        FROM sub_orders so
        JOIN stores s ON s.id = so.store_id
        WHERE so.order_id = ?
      `)
      .bind(orderId)
      .all<any>();

    const splitRules: AsaasSplitRule[] = [];
    for (const so of subOrders.results || []) {
      const walletId = String(so.asaas_wallet_id || '').trim();
      if (walletId) {
        const netValue = Number(((Number(so.store_net_amount) || 0) + (Number(so.delivery_fee) || 0)).toFixed(2));
        if (netValue > 0) {
          splitRules.push({
            walletId,
            fixedValue: netValue,
            description: `Repasse ${so.store_name}`
          });
        }
      }
    }
    return splitRules;
  };

  const isAuthorizedForOrder = (order: any): boolean => {
    if (user && (user.role === 'admin' || user.role === 'superadmin') && user.two_factor_enabled) return true;
    if (user && order.user_id && order.user_id === user.id) return true;
    const cookieToken = req.cookies?.[`${ORDER_COOKIE_PREFIX}${order.order_code}`];
    const tokenCandidate = cookieToken || body?.accessToken || req.query?.t || headers?.['x-order-token'];
    const tokenNotExpired =
      !order.access_token_expires_at || new Date(order.access_token_expires_at).getTime() > Date.now();
    if (order.access_token && tokenCandidate && tokenNotExpired && constantTimeEqual(String(tokenCandidate), String(order.access_token))) {
      return true;
    }
    return false;
  };

  // 3. POST /api/payments/charge/pix
  if (method === 'POST' && path === '/api/payments/charge/pix') {
    const { orderId, customer } = body || {};
    if (!orderId) {
      return { status: 400, data: { error: 'ID do pedido obrigatório.' } };
    }

    const order = await db.prepare('SELECT * FROM orders WHERE id = ? OR order_code = ?').bind(orderId, orderId).first<any>();
    if (!order) {
      return { status: 404, data: { error: 'Pedido não encontrado.' } };
    }

    if (!isAuthorizedForOrder(order)) {
      return { status: 403, data: { error: 'Acesso não autorizado para gerar cobrança deste pedido.' } };
    }

    const splitRules = await computeOrderSplitRules(order.id);
    const config = await getAsaasConfig(db);
    const asaas = new AsaasService(config);

    try {
      const pixRes = await asaas.createPixCharge({
        orderId: order.order_code,
        amount: order.total_amount,
        description: `Pedido ${order.order_code} - Shop da Cidade`,
        customer: {
          name: customer?.name || order.customer_name,
          email: customer?.email || order.customer_email,
          phone: customer?.phone || order.customer_phone,
          cpfCnpj: customer?.cpfCnpj || order.customer_cpf_cnpj
        },
        split: splitRules.length > 0 ? splitRules : undefined
      });

      await db
        .prepare(`
          UPDATE orders
          SET asaas_charge_id = ?, asaas_invoice_url = COALESCE(?, asaas_invoice_url),
              pix_code = ?, pix_qr_base64 = ?, payment_status = 'pending', updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `)
        .bind(pixRes.chargeId, pixRes.invoiceUrl || null, pixRes.pixCode, pixRes.pixQrBase64 || '', order.id)
        .run();

      return {
        status: 200,
        data: {
          success: true,
          chargeId: pixRes.chargeId,
          invoiceUrl: pixRes.invoiceUrl,
          pixCode: pixRes.pixCode,
          pixQrBase64: pixRes.pixQrBase64,
          amount: order.total_amount,
          orderCode: order.order_code,
          splitAppliedCount: splitRules.length
        }
      };
    } catch (err: any) {
      return { status: 400, data: { error: err.message || 'Erro ao gerar Pix no Asaas.' } };
    }
  }

  // 4. POST /api/payments/charge/card (Asaas Hosted Checkout — no raw card fields accepted)
  if (method === 'POST' && path === '/api/payments/charge/card') {
    const { orderId, customer, card, installments = 1 } = body || {};
    if (!orderId) {
      return { status: 400, data: { error: 'ID do pedido obrigatório.' } };
    }
    if (card && (card.number || card.ccv)) {
      return { status: 400, data: { error: 'Não envie número de cartão diretamente. Utilize a URL segura de checkout Asaas.' } };
    }

    const order = await db.prepare('SELECT * FROM orders WHERE id = ? OR order_code = ?').bind(orderId, orderId).first<any>();
    if (!order) {
      return { status: 404, data: { error: 'Pedido não encontrado.' } };
    }

    if (!isAuthorizedForOrder(order)) {
      return { status: 403, data: { error: 'Acesso não autorizado para processar cobrança deste pedido.' } };
    }

    const effectiveDoc = customer?.cpfCnpj || order.customer_cpf_cnpj;
    if (!isValidCpfOrCnpj(effectiveDoc)) {
      return { status: 400, data: { error: 'CPF ou CNPJ válido obrigatório para pagamento com cartão.' } };
    }

    const splitRules = await computeOrderSplitRules(order.id);
    const config = await getAsaasConfig(db);
    const asaas = new AsaasService(config);

    try {
      const originUrl = req.origin || 'https://shopdacidade.pages.dev';
      const cardRes = await asaas.createCardCharge({
        orderId: order.order_code,
        amount: order.total_amount,
        description: `Pedido ${order.order_code} - Shop da Cidade`,
        customer: {
          name: customer?.name || order.customer_name,
          email: customer?.email || order.customer_email,
          phone: customer?.phone || order.customer_phone,
          cpfCnpj: normalizeDigits(effectiveDoc),
          postalCode: customer?.postalCode,
          addressNumber: customer?.addressNumber
        },
        installments: Math.max(1, Math.min(12, Number(installments) || 1)),
        split: splitRules.length > 0 ? splitRules : undefined,
        callbackUrl: `${originUrl}/pedido/${order.order_code}`
      });

      if (cardRes.status === 'CONFIRMED' || cardRes.status === 'RECEIVED') {
        await db
          .prepare("UPDATE orders SET asaas_charge_id = ?, asaas_invoice_url = ?, payment_status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .bind(cardRes.chargeId, cardRes.invoiceUrl || null, order.id)
          .run();
        await db.prepare("UPDATE sub_orders SET status = 'preparing', updated_at = CURRENT_TIMESTAMP WHERE order_id = ?").bind(order.id).run();
      } else {
        await db
          .prepare('UPDATE orders SET asaas_charge_id = ?, asaas_invoice_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .bind(cardRes.chargeId, cardRes.invoiceUrl || null, order.id)
          .run();
      }

      return {
        status: 200,
        data: {
          success: true,
          chargeId: cardRes.chargeId,
          invoiceUrl: cardRes.invoiceUrl,
          status: cardRes.status,
          orderCode: order.order_code,
          splitAppliedCount: splitRules.length
        }
      };
    } catch (err: any) {
      return { status: 400, data: { error: err.message || 'Erro ao gerar checkout Asaas.' } };
    }
  }

  // 5. POST /api/payments/service-commission (Requires prestador/admin + 2FA)
  if (method === 'POST' && path === '/api/payments/service-commission') {
    const check = requireVerifiedStaff2FA(user, ['prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const { scheduleId, finalServiceAmount } = body || {};
    const numFinal = Number(finalServiceAmount);
    if (!scheduleId || Number.isNaN(numFinal) || numFinal <= 0) {
      return { status: 400, data: { error: 'ID do agendamento e valor positivo do serviço são obrigatórios.' } };
    }

    const schedule = await db
      .prepare(`
        SELECT ss.*, sp.business_name, sp.user_id as provider_user_id
        FROM service_schedules ss
        JOIN service_providers sp ON sp.id = ss.provider_id
        WHERE ss.id = ?
      `)
      .bind(scheduleId)
      .first<any>();

    if (!schedule) {
      return { status: 404, data: { error: 'Agendamento de serviço não encontrado.' } };
    }

    const isAdmin = user!.role === 'admin' || user!.role === 'superadmin';
    if (!isAdmin && schedule.provider_user_id !== user!.id) {
      return { status: 403, data: { error: 'Acesso negado. Apenas o prestador responsável ou administrador pode faturar este atendimento.' } };
    }

    const config = await getAsaasConfig(db);
    const asaas = new AsaasService(config);
    const serviceCommRow = await db.prepare("SELECT value FROM platform_settings WHERE key = 'service_commission_rate'").first<{ value: string }>();
    const commissionPercent = serviceCommRow ? parseFloat(serviceCommRow.value) : config.defaultCommissionPercent;

    try {
      const result = await asaas.createServiceCommissionCharge({
        serviceScheduleId: schedule.id,
        customerName: schedule.client_name,
        customerPhone: schedule.client_phone,
        serviceName: schedule.service_name,
        finalAmount: numFinal,
        commissionPercent,
        providerName: schedule.business_name
      });

      await db
        .prepare(`
          UPDATE service_schedules
          SET total_price = ?, status = 'completed', notes = COALESCE(notes, '') || ?
          WHERE id = ?
        `)
        .bind(numFinal, ` [Valor final presencial: R$ ${numFinal.toFixed(2)} - Comissão Asaas: R$ ${result.commissionAmount.toFixed(2)}]`, schedule.id)
        .run();

      return {
        status: 200,
        data: {
          success: true,
          chargeId: result.chargeId,
          commissionAmount: result.commissionAmount,
          commissionPercent,
          pixCode: result.pixCode,
          pixQrBase64: result.pixQrBase64,
          message: 'Cobrança de comissão de serviço gerada com sucesso.'
        }
      };
    } catch (err: any) {
      return { status: 400, data: { error: err.message || 'Erro ao gerar comissão de serviço.' } };
    }
  }

  // 6. POST /api/payments/webhook (Validates token + externalReference + chargeId + amount >= expected)
  if (method === 'POST' && path === '/api/payments/webhook') {
    const config = await getAsaasConfig(db);
    const incomingToken = headers?.['asaas-access-token'] || headers?.['Asaas-Access-Token'] || headers?.['asaas_access_token'];

    if (!config.webhookToken) {
      return { status: 401, data: { error: 'Token de webhook Asaas não configurado no painel administrativo.' } };
    }

    if (!incomingToken || !constantTimeEqual(incomingToken, config.webhookToken)) {
      return { status: 401, data: { error: 'Token de autenticação do webhook Asaas não autorizado.' } };
    }

    const event = body?.event;
    const payment = body?.payment;
    if (!payment) {
      return { status: 200, data: { received: true } };
    }

    const externalRef = payment.externalReference;
    const paidValue = Number(payment.value || 0);

    if (event === 'PAYMENT_RECEIVED' || event === 'PAYMENT_CONFIRMED') {
      if (externalRef && externalRef.startsWith('sub_')) {
        const sub = await db
          .prepare('SELECT us.id, sp.price FROM user_subscriptions us JOIN subscription_plans sp ON sp.id = us.plan_id WHERE us.id = ?')
          .bind(externalRef)
          .first<{ id: string; price: number }>();
        if (sub && paidValue + 0.05 < Number(sub.price || 0)) {
          return { status: 400, data: { error: 'Valor recebido inferior ao valor do plano.' } };
        }
        await activateSubscriptionRecord(db, externalRef);
        await db
          .prepare(`
            INSERT INTO audit_logs (id, user_name, action, entity_type, entity_id, details_json, created_at)
            VALUES (?, 'Asaas Webhook', 'SUBSCRIPTION_ACTIVATED', 'subscription', ?, ?, CURRENT_TIMESTAMP)
          `)
          .bind('log_' + crypto.randomUUID().slice(0, 8), externalRef, JSON.stringify({ id: payment.id, status: payment.status, value: paidValue }))
          .run();
      } else if (externalRef && externalRef.startsWith('svc_')) {
        const scheduleId = externalRef.replace('svc_', '');
        await db
          .prepare(`
            UPDATE service_schedules
            SET status = 'completed', notes = COALESCE(notes, '') || ' [Comissão paga via Asaas]'
            WHERE id = ?
          `)
          .bind(scheduleId)
          .run();
      } else if (externalRef) {
        const order = await db
          .prepare('SELECT id, total_amount, asaas_charge_id FROM orders WHERE order_code = ? OR id = ?')
          .bind(externalRef, externalRef)
          .first<any>();
        if (order) {
          if (order.asaas_charge_id && payment.id && !constantTimeEqual(String(order.asaas_charge_id), String(payment.id))) {
            return { status: 400, data: { error: 'ID de cobrança divergente para este pedido.' } };
          }
          if (paidValue + 0.05 < Number(order.total_amount || 0)) {
            await db
              .prepare(`
                INSERT INTO audit_logs (id, user_name, action, entity_type, entity_id, details_json, created_at)
                VALUES (?, 'Asaas Webhook', 'PAYMENT_VALUE_MISMATCH', 'order', ?, ?, CURRENT_TIMESTAMP)
              `)
              .bind('log_' + crypto.randomUUID().slice(0, 8), order.id, JSON.stringify({ expected: order.total_amount, received: paidValue, paymentId: payment.id }))
              .run();
            return { status: 400, data: { error: 'Valor pago inferior ao total do pedido.' } };
          }

          await db.prepare("UPDATE orders SET payment_status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(order.id).run();
          await db.prepare("UPDATE sub_orders SET status = 'preparing', updated_at = CURRENT_TIMESTAMP WHERE order_id = ? AND status = 'pending'").bind(order.id).run();

          await db
            .prepare(`
              INSERT INTO audit_logs (id, user_name, action, entity_type, entity_id, details_json, created_at)
              VALUES (?, 'Asaas Webhook', 'PAYMENT_CONFIRMED', 'order', ?, ?, CURRENT_TIMESTAMP)
            `)
            .bind('log_' + crypto.randomUUID().slice(0, 8), order.id, JSON.stringify({ id: payment.id, status: payment.status, value: paidValue }))
            .run();
        }
      }
    } else if (event === 'PAYMENT_REFUNDED' || event === 'PAYMENT_OVERDUE') {
      if (externalRef && !externalRef.startsWith('svc_') && !externalRef.startsWith('sub_')) {
        const nextPayStatus = event === 'PAYMENT_REFUNDED' ? 'refunded' : 'failed';
        const order = await db.prepare('SELECT id, payment_status FROM orders WHERE order_code = ? OR id = ?').bind(externalRef, externalRef).first<any>();
        if (order && order.payment_status !== nextPayStatus) {
          await db.prepare('UPDATE orders SET payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(nextPayStatus, order.id).run();
          if (event === 'PAYMENT_REFUNDED') {
            const { results: itemsToRestore } = await db
              .prepare(`
                SELECT oi.product_id, oi.quantity
                FROM order_items oi
                JOIN sub_orders so ON so.id = oi.sub_order_id
                WHERE so.order_id = ? AND so.status != 'cancelled'
              `)
              .bind(order.id)
              .all<any>();
            for (const it of itemsToRestore || []) {
              await db.prepare('UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?').bind(it.quantity, it.product_id).run();
            }
            await db.prepare("UPDATE sub_orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE order_id = ?").bind(order.id).run();
          }
        }
      }
    }

    return { status: 200, data: { success: true, processedEvent: event } };
  }

  // 7. POST /api/payments/simulate-success (Admin + 2FA only)
  if (method === 'POST' && path === '/api/payments/simulate-success') {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) return check.response;

    const { orderCode } = body || {};
    if (!orderCode) return { status: 400, data: { error: 'orderCode obrigatório.' } };

    await db.prepare("UPDATE orders SET payment_status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE order_code = ?").bind(orderCode).run();
    await db
      .prepare("UPDATE sub_orders SET status = 'preparing', updated_at = CURRENT_TIMESTAMP WHERE order_id = (SELECT id FROM orders WHERE order_code = ?)")
      .bind(orderCode)
      .run();

    return { status: 200, data: { success: true, message: `Pagamento do pedido ${orderCode} simulado e confirmado!` } };
  }

  return null;
}
