// Shop da Cidade - Payment Routes (Asaas Integration, Pix, Card, Commissions & Webhooks)
import { DatabaseAdapter } from '../db';
import { AsaasService, AsaasSplitRule, getAsaasConfig } from '../services/asaas';
import { constantTimeEqual, encryptSecret, isMaskedPlaceholder, maskSecret } from '../services/secrets';
import { activateSubscriptionRecord } from './subscriptions';
import { User } from '../types';

export async function handlePaymentsRoutes(
  req: { method: string; path: string; query?: Record<string, string>; body?: any; headers: any; user?: User | null },
  db: DatabaseAdapter
) {
  const { method, path, body, headers, user } = req;

  // 1. GET /api/payments/config - Admin-only payment configuration status (never returns plain API key)
  if (method === 'GET' && path === '/api/payments/config') {
    if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
      return { status: 403, data: { error: 'Acesso restrito ao Painel Central da Administração.' } };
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
        webhookUrl: '/api/payments/webhook'
      }
    };
  }

  // 2. POST /api/payments/config - Super Admin updates Asaas settings (encrypts API key & webhook token)
  if (method === 'POST' && path === '/api/payments/config') {
    if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
      return { status: 403, data: { error: 'Acesso restrito ao Super Admin.' } };
    }

    const { apiKey, environment = 'sandbox', webhookToken, defaultCommissionPercent } = body || {};

    if (typeof apiKey === 'string') {
      const cleanKey = apiKey.trim();
      if (cleanKey && !isMaskedPlaceholder(cleanKey)) {
        const encryptedKey = await encryptSecret(cleanKey);
        await db.prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('asaas_api_key', ?, CURRENT_TIMESTAMP)").bind(encryptedKey).run();
      }
    }
    if (environment !== undefined) {
      await db.prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('asaas_environment', ?, CURRENT_TIMESTAMP)").bind(environment === 'production' ? 'production' : 'sandbox').run();
    }
    if (typeof webhookToken === 'string') {
      const cleanWebhook = webhookToken.trim();
      if (cleanWebhook && !isMaskedPlaceholder(cleanWebhook)) {
        const encryptedWebhook = await encryptSecret(cleanWebhook);
        await db.prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('asaas_webhook_token', ?, CURRENT_TIMESTAMP)").bind(encryptedWebhook).run();
      }
    }
    if (defaultCommissionPercent !== undefined && !Number.isNaN(Number(defaultCommissionPercent))) {
      await db.prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('default_commission_rate', ?, CURRENT_TIMESTAMP)").bind(String(defaultCommissionPercent)).run();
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
        message: 'Configurações do Asaas salvas com criptografia no servidor!'
      }
    };
  }

  // Helper to compute Asaas split rules from sub-orders + store wallet IDs
  const computeOrderSplitRules = async (orderId: string): Promise<AsaasSplitRule[]> => {
    const subOrders = await db.prepare(`
      SELECT so.store_net_amount, so.delivery_fee, s.name as store_name, s.asaas_wallet_id
      FROM sub_orders so
      JOIN stores s ON s.id = so.store_id
      WHERE so.order_id = ?
    `).bind(orderId).all<any>();

    const splitRules: AsaasSplitRule[] = [];
    for (const so of (subOrders.results || [])) {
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

  // Helper: verify caller is order owner, admin, or presents valid order accessToken
  const isAuthorizedForOrder = (order: any, providedToken?: string | null): boolean => {
    if (user && (user.role === 'admin' || user.role === 'superadmin')) return true;
    if (user && order.user_id && order.user_id === user.id) return true;
    if (order.access_token && providedToken && constantTimeEqual(providedToken, order.access_token)) {
      return true;
    }
    return false;
  };

  // 3. POST /api/payments/charge/pix - Generate Pix Charge for an Order
  if (method === 'POST' && path === '/api/payments/charge/pix') {
    const { orderId, customer, accessToken } = body || {};
    if (!orderId) {
      return { status: 400, data: { error: 'ID do pedido obrigatório.' } };
    }

    const order = await db.prepare('SELECT * FROM orders WHERE id = ? OR order_code = ?').bind(orderId, orderId).first<any>();
    if (!order) {
      return { status: 404, data: { error: 'Pedido não encontrado.' } };
    }

    const tokenCandidate = accessToken || req.query?.t || headers?.['x-order-token'];
    if (!isAuthorizedForOrder(order, tokenCandidate)) {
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
          email: customer?.email || order.customer_email || 'cliente@shopdacidade.com.br',
          phone: customer?.phone || order.customer_phone,
          cpfCnpj: customer?.cpfCnpj || order.customer_cpf_cnpj
        },
        split: splitRules.length > 0 ? splitRules : undefined
      });

      // Save Pix info to order
      await db.prepare(`
        UPDATE orders
        SET asaas_charge_id = ?, pix_code = ?, pix_qr_base64 = ?, payment_status = 'pending', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).bind(pixRes.chargeId, pixRes.pixCode, pixRes.pixQrBase64 || pixRes.pixQrCodeUrl || '', order.id).run();

      return {
        status: 200,
        data: {
          success: true,
          chargeId: pixRes.chargeId,
          pixCode: pixRes.pixCode,
          pixQrCodeUrl: pixRes.pixQrCodeUrl,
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

  // 4. POST /api/payments/charge/card - Process Credit Card payment
  if (method === 'POST' && path === '/api/payments/charge/card') {
    const { orderId, customer, card, installments = 1, accessToken } = body || {};
    if (!orderId || !card) {
      return { status: 400, data: { error: 'Dados do pedido e do cartão obrigatórios.' } };
    }

    const order = await db.prepare('SELECT * FROM orders WHERE id = ? OR order_code = ?').bind(orderId, orderId).first<any>();
    if (!order) {
      return { status: 404, data: { error: 'Pedido não encontrado.' } };
    }

    const tokenCandidate = accessToken || req.query?.t || headers?.['x-order-token'];
    if (!isAuthorizedForOrder(order, tokenCandidate)) {
      return { status: 403, data: { error: 'Acesso não autorizado para processar cobrança deste pedido.' } };
    }

    const splitRules = await computeOrderSplitRules(order.id);
    const config = await getAsaasConfig(db);
    const asaas = new AsaasService(config);

    try {
      const cardRes = await asaas.createCardCharge({
        orderId: order.order_code,
        amount: order.total_amount,
        description: `Pedido ${order.order_code} - Shop da Cidade`,
        customer: {
          name: customer?.name || order.customer_name,
          email: customer?.email || order.customer_email || 'cliente@shopdacidade.com.br',
          phone: customer?.phone || order.customer_phone,
          cpfCnpj: customer?.cpfCnpj || order.customer_cpf_cnpj,
          postalCode: customer?.postalCode,
          addressNumber: customer?.addressNumber
        },
        card,
        installments,
        split: splitRules.length > 0 ? splitRules : undefined
      });

      if (cardRes.status === 'CONFIRMED' || cardRes.status === 'RECEIVED') {
        await db.prepare("UPDATE orders SET asaas_charge_id = ?, payment_status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(cardRes.chargeId, order.id).run();
        await db.prepare("UPDATE sub_orders SET status = 'preparing', updated_at = CURRENT_TIMESTAMP WHERE order_id = ?").bind(order.id).run();
      } else {
        await db.prepare("UPDATE orders SET asaas_charge_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(cardRes.chargeId, order.id).run();
      }

      return {
        status: 200,
        data: {
          success: true,
          chargeId: cardRes.chargeId,
          status: cardRes.status,
          orderCode: order.order_code,
          splitAppliedCount: splitRules.length
        }
      };
    } catch (err: any) {
      return { status: 400, data: { error: err.message || 'Erro ao processar cartão no Asaas.' } };
    }
  }

  // 5. POST /api/payments/service-commission - Generate commission charge for Ótica, Manicure, Barbeiro after appointment
  if (method === 'POST' && path === '/api/payments/service-commission') {
    if (!user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }

    const { scheduleId, finalServiceAmount } = body || {};
    if (!scheduleId || !finalServiceAmount) {
      return { status: 400, data: { error: 'ID do agendamento e valor final do serviço são obrigatórios.' } };
    }

    const schedule = await db.prepare(`
      SELECT ss.*, sp.business_name, sp.user_id as provider_user_id
      FROM service_schedules ss
      JOIN service_providers sp ON sp.id = ss.provider_id
      WHERE ss.id = ?
    `).bind(scheduleId).first<any>();

    if (!schedule) {
      return { status: 404, data: { error: 'Agendamento de serviço não encontrado.' } };
    }

    const isAdmin = user.role === 'admin' || user.role === 'superadmin';
    if (!isAdmin && schedule.provider_user_id !== user.id) {
      return { status: 403, data: { error: 'Acesso negado. Apenas o prestador responsável ou administrador pode faturar este atendimento.' } };
    }

    const config = await getAsaasConfig(db);
    const asaas = new AsaasService(config);

    const commissionPercent = config.defaultCommissionPercent;

    try {
      const result = await asaas.createServiceCommissionCharge({
        serviceScheduleId: schedule.id,
        customerName: schedule.client_name,
        customerPhone: schedule.client_phone,
        serviceName: schedule.service_name,
        finalAmount: Number(finalServiceAmount),
        commissionPercent,
        providerName: schedule.business_name
      });

      // Update schedule with confirmed final amount and commission
      await db.prepare(`
        UPDATE service_schedules
        SET total_price = ?, status = 'completed', notes = COALESCE(notes, '') || ?
        WHERE id = ?
      `).bind(
        Number(finalServiceAmount),
        ` [Valor final presencial: R$ ${Number(finalServiceAmount).toFixed(2)} - Comissão Asaas: R$ ${result.commissionAmount.toFixed(2)}]`,
        schedule.id
      ).run();

      return {
        status: 200,
        data: {
          success: true,
          chargeId: result.chargeId,
          commissionAmount: result.commissionAmount,
          commissionPercent,
          pixCode: result.pixCode,
          pixQrCodeUrl: result.pixQrCodeUrl,
          message: 'Cobrança de comissão de serviço gerada com sucesso.'
        }
      };
    } catch (err: any) {
      return { status: 400, data: { error: err.message || 'Erro ao gerar comissão de serviço.' } };
    }
  }

  // 6. POST /api/payments/webhook - Asaas Webhook receiver with mandatory constant-time token verification
  if (method === 'POST' && path === '/api/payments/webhook') {
    const config = await getAsaasConfig(db);
    const incomingToken = headers?.['asaas-access-token'] || headers?.['Asaas-Access-Token'] || headers?.['asaas_access_token'];

    if (!config.webhookToken) {
      console.warn('[Asaas Webhook] Tentativa rejeitada: webhookToken ainda não configurado no servidor.');
      return { status: 401, data: { error: 'Token de webhook Asaas não configurado no painel administrativo.' } };
    }

    if (!incomingToken || !constantTimeEqual(incomingToken, config.webhookToken)) {
      console.warn('[Asaas Webhook] Tentativa rejeitada: token de webhook inválido ou ausente.');
      return { status: 401, data: { error: 'Token de autenticação do webhook Asaas não autorizado.' } };
    }

    const event = body?.event;
    const payment = body?.payment;

    console.log(`[Asaas Webhook] Evento recebido autenticado: ${event}`, payment?.id, payment?.externalReference);

    if (!payment) {
      return { status: 200, data: { received: true } };
    }

    const externalRef = payment.externalReference; // e.g. "SDC-1234ABCD" or "svc_xxx"

    if (event === 'PAYMENT_RECEIVED' || event === 'PAYMENT_CONFIRMED') {
      if (externalRef && externalRef.startsWith('sub_')) {
        await activateSubscriptionRecord(db, externalRef);
        await db.prepare(`
          INSERT INTO audit_logs (id, user_name, action, entity_type, entity_id, details_json, created_at)
          VALUES (?, 'Asaas Webhook', 'SUBSCRIPTION_ACTIVATED', 'subscription', ?, ?, CURRENT_TIMESTAMP)
        `).bind('log_' + crypto.randomUUID().slice(0, 8), externalRef, JSON.stringify({ id: payment.id, status: payment.status, value: payment.value })).run();
      } else if (externalRef && externalRef.startsWith('svc_')) {
        const scheduleId = externalRef.replace('svc_', '');
        await db.prepare(`
          UPDATE service_schedules
          SET status = 'completed', notes = COALESCE(notes, '') || ' [Comissão paga via Asaas]'
          WHERE id = ?
        `).bind(scheduleId).run();
      } else if (externalRef) {
        const order = await db.prepare('SELECT id FROM orders WHERE order_code = ? OR id = ?').bind(externalRef, externalRef).first<any>();
        if (order) {
          await db.prepare("UPDATE orders SET payment_status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(order.id).run();
          await db.prepare("UPDATE sub_orders SET status = 'preparing', updated_at = CURRENT_TIMESTAMP WHERE order_id = ? AND status = 'pending'").bind(order.id).run();

          await db.prepare(`
            INSERT INTO audit_logs (id, user_name, action, entity_type, entity_id, details_json, created_at)
            VALUES (?, 'Asaas Webhook', 'PAYMENT_CONFIRMED', 'order', ?, ?, CURRENT_TIMESTAMP)
          `).bind('log_' + crypto.randomUUID().slice(0, 8), order.id, JSON.stringify({ id: payment.id, status: payment.status, value: payment.value })).run();
        }
      }
    } else if (event === 'PAYMENT_REFUNDED' || event === 'PAYMENT_OVERDUE') {
      if (externalRef && !externalRef.startsWith('svc_') && !externalRef.startsWith('sub_')) {
        const nextPayStatus = event === 'PAYMENT_REFUNDED' ? 'refunded' : 'failed';
        const order = await db.prepare('SELECT id, payment_status FROM orders WHERE order_code = ? OR id = ?').bind(externalRef, externalRef).first<any>();
        if (order && order.payment_status !== nextPayStatus) {
          await db.prepare('UPDATE orders SET payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(nextPayStatus, order.id).run();
          if (event === 'PAYMENT_REFUNDED') {
            const { results: itemsToRestore } = await db.prepare(`
              SELECT oi.product_id, oi.quantity
              FROM order_items oi
              JOIN sub_orders so ON so.id = oi.sub_order_id
              WHERE so.order_id = ? AND so.status != 'cancelled'
            `).bind(order.id).all<any>();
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

  // 7. POST /api/payments/simulate-success - Restricted strictly to administrators for testing
  if (method === 'POST' && path === '/api/payments/simulate-success') {
    if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
      return { status: 403, data: { error: 'Acesso negado. Apenas administradores podem simular pagamentos.' } };
    }

    const { orderCode } = body || {};
    if (!orderCode) return { status: 400, data: { error: 'orderCode obrigatório.' } };

    await db.prepare("UPDATE orders SET payment_status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE order_code = ?").bind(orderCode).run();
    await db.prepare("UPDATE sub_orders SET status = 'preparing', updated_at = CURRENT_TIMESTAMP WHERE order_id = (SELECT id FROM orders WHERE order_code = ?)").bind(orderCode).run();

    return { status: 200, data: { success: true, message: `Pagamento do pedido ${orderCode} simulado e confirmado!` } };
  }

  return null;
}
