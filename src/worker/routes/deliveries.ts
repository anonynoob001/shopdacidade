// Shop Carajás - Couriers & Deliveries Module (Local Couriers & Vainabag Delivery API)
import { DatabaseAdapter } from '../db';
import { constantTimeEqual, decryptSecret } from '../services/secrets';
import { getVainabagService } from '../services/vainabag';
import { User } from '../types';

const COURIER_GONE_RESPONSE = {
  status: 410,
  data: {
    error: 'O módulo de entregadores próprios foi desativado. As entregas operam exclusivamente via Vai na Bag ou entrega própria das lojas.'
  }
};

export async function handleDeliveriesRoutes(req: { method: string; path: string; headers?: Record<string, string>; body?: any; user?: User | null }, db: DatabaseAdapter) {
  const { method, path, headers, body, user } = req;

  // Legacy courier endpoints deprecated (platform uses Vai na Bag logistics)
  if (
    path === '/api/deliveries/register-courier' ||
    path === '/api/couriers/profile' ||
    path === '/api/couriers/availability' ||
    path === '/api/deliveries/available' ||
    path === '/api/deliveries/my-active' ||
    path === '/api/deliveries/my-history' ||
    /^\/api\/deliveries\/[a-zA-Z0-9_-]+\/(accept|status)$/.test(path)
  ) {
    return COURIER_GONE_RESPONSE;
  }

  // GET /api/deliveries/vainabag/status
  if (method === 'GET' && path === '/api/deliveries/vainabag/status') {
    const vainabag = await getVainabagService(db);
    const settingsRows = await db.prepare("SELECT key, value FROM platform_settings WHERE key LIKE 'vainabag_%'").all<any>();
    const conf: Record<string, string> = {};
    for (const r of settingsRows?.results || []) conf[r.key] = r.value;

    return {
      status: 200,
      data: {
        is_configured: vainabag.isConfigured(),
        environment: conf['vainabag_env'] || 'sandbox',
        client_id_masked: conf['vainabag_client_id'] ? `${conf['vainabag_client_id'].slice(0, 6)}...` : '',
        store_code: conf['vainabag_store_code'] || ''
      }
    };
  }

  // POST /api/deliveries/vainabag/quote (Estimate delivery fee)
  if (method === 'POST' && path === '/api/deliveries/vainabag/quote') {
    const { neighborhood, package_value = 50 } = body || {};
    const vainabag = await getVainabagService(db);
    const quote = await vainabag.estimateDeliveryFee({
      neighborhood: neighborhood || 'Centro',
      packageValue: Number(package_value)
    });
    return { status: 200, data: quote };
  }

  // POST /api/deliveries/vainabag/dispatch (Dispatch order delivery to Vainabag)
  if (method === 'POST' && path === '/api/deliveries/vainabag/dispatch') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const { sub_order_id } = body || {};
    if (!sub_order_id) {
      return { status: 400, data: { error: 'ID do pedido obrigatório.' } };
    }

    const subOrder = await db.prepare(`
      SELECT so.id, so.sub_order_code, so.store_id, so.store_subtotal, so.delivery_fee, so.status,
             s.user_id as store_user_id, s.name as store_name, s.phone as store_phone,
             s.street as store_street, s.number as store_number, s.neighborhood as store_neighborhood,
             o.customer_name, o.customer_phone, o.shipping_address_json, o.payment_method
      FROM sub_orders so
      JOIN stores s ON s.id = so.store_id
      JOIN orders o ON o.id = so.order_id
      WHERE so.id = ?
    `).bind(sub_order_id).first<any>();

    if (!subOrder) {
      return { status: 404, data: { error: 'Pedido não encontrado.' } };
    }

    const isAdmin = user.role === 'admin' || user.role === 'superadmin';
    if (!isAdmin && subOrder.store_user_id !== user.id) {
      return { status: 403, data: { error: 'Acesso negado. Apenas o lojista responsável ou administrador pode solicitar entrega deste pedido.' } };
    }

    let parsedAddress: Record<string, any> = {};
    if (subOrder.shipping_address_json) {
      try {
        parsedAddress = typeof subOrder.shipping_address_json === 'string'
          ? JSON.parse(subOrder.shipping_address_json)
          : subOrder.shipping_address_json;
      } catch {
        parsedAddress = {};
      }
    }

    const items = await db.prepare('SELECT product_name as name, quantity, unit_price as price FROM order_items WHERE sub_order_id = ?').bind(sub_order_id).all<any>();
    const totalAmount = Number(subOrder.store_subtotal || 0) + Number(subOrder.delivery_fee || 0);

    const vainabag = await getVainabagService(db);
    const dispatchResult = await vainabag.createDeliveryOrder({
      order_id: subOrder.sub_order_code || sub_order_id,
      customer_name: subOrder.customer_name || 'Cliente',
      customer_phone: subOrder.customer_phone || '(94) 99123-4567',
      pickup_address: {
        store_name: subOrder.store_name,
        phone: subOrder.store_phone || '',
        street: subOrder.store_street || '',
        number: subOrder.store_number || 'S/N',
        neighborhood: subOrder.store_neighborhood || 'Centro',
        city: 'Canaã dos Carajás',
        state: 'PA'
      },
      delivery_address: {
        street: parsedAddress.street || 'Av. Weyne Cavalcante',
        number: parsedAddress.number || 'S/N',
        neighborhood: parsedAddress.neighborhood || 'Centro',
        city: parsedAddress.city || 'Canaã dos Carajás',
        state: parsedAddress.state || 'PA',
        zip_code: parsedAddress.zip_code || '68537-000',
        complement: parsedAddress.complement || ''
      },
      items: items?.results?.length ? items.results : [{ name: 'Pedido Shop da Cidade', quantity: 1, price: totalAmount }],
      total_amount: totalAmount,
      payment_method: subOrder.payment_method || 'PIX'
    });

    const trackingNote = `Vainabag Rastreio: ${dispatchResult.tracking_id}${dispatchResult.is_simulation ? ' (Simulação/Sandbox)' : ''}`;

    // Update sub_order status to out_for_delivery and persist tracking reference
    await db.prepare(`
      UPDATE sub_orders
      SET status = 'out_for_delivery', tracking_notes = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(trackingNote, sub_order_id).run();

    return {
      status: 200,
      data: {
        success: true,
        message: dispatchResult.is_simulation
          ? `Entrega solicitada em modo Sandbox Vainabag (Código: ${dispatchResult.tracking_id}).`
          : `Entregador Vainabag solicitado com sucesso! Rastreio: ${dispatchResult.tracking_id}`,
        dispatch: dispatchResult
      }
    };
  }

  // POST /api/deliveries/vainabag/simulate (Advance sandbox order - restricted to admin/superadmin)
  if (method === 'POST' && path === '/api/deliveries/vainabag/simulate') {
    if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
      return { status: 403, data: { error: 'Acesso negado. Apenas administradores podem simular etapas de entrega.' } };
    }

    const { order_id, step } = body || {};
    if (!order_id || !step) {
      return { status: 400, data: { error: 'order_id e step são obrigatórios.' } };
    }

    const vainabag = await getVainabagService(db);
    const simResult = await vainabag.simulateStep(order_id, step);
    return { status: 200, data: simResult };
  }

  // POST /api/deliveries/vainabag/webhook (Receive delivery status updates from Vainabag)
  if (method === 'POST' && path === '/api/deliveries/vainabag/webhook') {
    const tokenRow = await db.prepare("SELECT value FROM platform_settings WHERE key = 'vainabag_webhook_token'").first<{ value: string }>();
    const expectedToken = (await decryptSecret(tokenRow?.value)).trim();
    const incomingToken = headers?.['x-vainabag-token'] || headers?.['x-webhook-token'] || headers?.['authorization']?.replace(/^Bearer\s+/i, '');

    if (!expectedToken) {
      return { status: 401, data: { error: 'Token de webhook Vai na Bag não configurado no painel administrativo.' } };
    }
    if (!incomingToken || !constantTimeEqual(incomingToken, expectedToken)) {
      return { status: 401, data: { error: 'Token de webhook Vainabag inválido.' } };
    }

    const externalOrderId = body?.external_order_id || body?.order_id;
    const rawStatus = String(body?.status || '').toUpperCase();

    if (!externalOrderId || !rawStatus) {
      return { status: 200, data: { received: true } };
    }

    const statusMapping: Record<string, string> = {
      EM_PREPARO: 'preparing',
      PRONTO: 'ready_for_pickup',
      COLETADO: 'out_for_delivery',
      EM_ROTA: 'out_for_delivery',
      ENTREGUE: 'delivered',
      CANCELADO: 'cancelled'
    };

    const mappedStatus = statusMapping[rawStatus];
    if (mappedStatus) {
      const subOrder = await db.prepare('SELECT id FROM sub_orders WHERE sub_order_code = ? OR id = ?').bind(externalOrderId, externalOrderId).first<any>();
      if (subOrder) {
        await db.prepare(`
          UPDATE sub_orders
          SET status = ?, tracking_notes = COALESCE(tracking_notes, '') || ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).bind(mappedStatus, ` | Vainabag: ${rawStatus}`, subOrder.id).run();

        try {
          await db.prepare(`
            INSERT INTO audit_logs (id, user_name, action, entity_type, entity_id, details_json, created_at)
            VALUES (?, 'Vainabag Webhook', ?, 'sub_order', ?, ?, CURRENT_TIMESTAMP)
          `).bind('log_' + crypto.randomUUID().slice(0, 8), `VAINABAG_${rawStatus}`, subOrder.id, JSON.stringify(body)).run();
        } catch (_) {}
      }
    }

    return { status: 200, data: { success: true, status: mappedStatus || rawStatus } };
  }

  return null;
}
