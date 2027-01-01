// Shop da Cidade - Orders & Checkout Routes (Server-Calculated Pricing, Hosted Card Checkout, Short-Lived HttpOnly Order Cookie)
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { AsaasService, AsaasSplitRule, generateLocalPixQrDataUrl, getAsaasConfig } from '../services/asaas';
import { createNotification, sendOrderEmailIfConfigured } from '../services/notify';
import { constantTimeEqual } from '../services/secrets';
import { evaluateCouponForCart } from './community';
import {
  buildCookieHeader,
  checkEndpointRateLimit,
  extractClientIp,
  ORDER_COOKIE_PREFIX
} from '../utils/httpSecurity';
import {
  formatPhoneBR,
  isValidCpfOrCnpj,
  isValidEmail,
  isValidPhoneBR,
  normalizeDigits
} from '../utils/security';

function generatePixPayload(key: string, beneficiary: string, city: string, amount: number, txid: string): string {
  const cleanCity = city.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().slice(0, 15);
  const cleanBeneficiary = beneficiary.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().slice(0, 25);
  const formattedAmount = amount.toFixed(2);
  const part = (id: string, val: string) => `${id}${val.length.toString().padStart(2, '0')}${val}`;

  const raw =
    part('00', '01') +
    part('01', '12') +
    part('26', `${part('00', 'BR.GOV.BCB.PIX')}${part('01', key)}`) +
    part('52', '0000') +
    part('53', '986') +
    part('54', formattedAmount) +
    part('58', 'BR') +
    part('59', cleanBeneficiary) +
    part('60', cleanCity) +
    part('62', `${part('05', txid)}`) +
    '6304';

  let crc = 0xffff;
  for (let i = 0; i < raw.length; i++) {
    crc ^= raw.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return `${raw}${crc.toString(16).toUpperCase().padStart(4, '0')}`;
}

export async function handleOrdersRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, query, headers, body, user } = req;
  const ip = req.clientIp || extractClientIp(headers || {});

  // POST /api/orders (Create multi-store checkout order — requires account, 100% server-calculated pricing)
  if (method === 'POST' && path === '/api/orders') {
    if (!user) {
      return {
        status: 401,
        data: { error: 'Entre na sua conta ou crie um cadastro gratuito para finalizar o pedido.' }
      };
    }

    const rl = await checkEndpointRateLimit(db, 'create_order', ip, 20, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas tentativas de pedido em sequência. Aguarde um minuto.' } };
    }

    const {
      customer_name,
      customer_email,
      customer_phone,
      customer_cpf_cnpj,
      delivery_type = 'delivery',
      shipping_address,
      payment_method = 'pix',
      credit_card,
      installments = 1,
      items = [],
      coupon_code,
      notes
    } = body || {};

    if (!customer_name || String(customer_name).trim().length < 2) {
      return { status: 400, data: { error: 'Nome completo do cliente é obrigatório.' } };
    }
    if (!isValidEmail(customer_email)) {
      return { status: 400, data: { error: 'Informe um e-mail válido.' } };
    }
    if (!isValidPhoneBR(customer_phone)) {
      return { status: 400, data: { error: 'Informe um telefone/WhatsApp válido com DDD.' } };
    }

    if (credit_card && (credit_card.number || credit_card.ccv)) {
      return {
        status: 400,
        data: {
          error: 'Dados de cartão não devem ser enviados diretamente ao servidor. Utilize o checkout seguro hospedado do Asaas.'
        }
      };
    }

    const allowedPayments = ['pix', 'credit_card', 'delivery_cash', 'delivery_card'];
    if (!allowedPayments.includes(payment_method)) {
      return { status: 400, data: { error: 'Forma de pagamento inválida.' } };
    }

    if (!Array.isArray(items) || items.length === 0) {
      return { status: 400, data: { error: 'O carrinho está vazio.' } };
    }

    if (delivery_type === 'delivery' && (!shipping_address || !shipping_address.street || !shipping_address.neighborhood)) {
      return { status: 400, data: { error: 'Endereço de entrega completo com bairro em Canaã dos Carajás é obrigatório.' } };
    }

    if (customer_cpf_cnpj && !isValidCpfOrCnpj(customer_cpf_cnpj)) {
      return { status: 400, data: { error: 'CPF ou CNPJ informado é inválido.' } };
    }

    if ((payment_method === 'credit_card' || payment_method === 'pix') && !isValidCpfOrCnpj(customer_cpf_cnpj)) {
      return { status: 400, data: { error: 'Informe um CPF ou CNPJ válido para pagamento via Pix ou cartão.' } };
    }

    // 1. Fetch products & stores strictly from DB (ignore client-side prices/totals)
    const productIds = items.map((it: any) => String(it.product_id || '').trim()).filter(Boolean);
    if (productIds.length === 0) {
      return { status: 400, data: { error: 'Nenhum produto válido no pedido.' } };
    }
    const placeholders = productIds.map(() => '?').join(',');
    const { results: dbProducts } = await db
      .prepare(`
        SELECT p.*, s.id as store_real_id, s.name as store_name, s.slug as store_slug,
               s.delivery_fee_base, s.free_delivery_minimum, s.commission_rate_override,
               s.street as store_street, s.number as store_number, s.neighborhood as store_neighborhood,
               s.neighborhood_fees_json, s.asaas_wallet_id, s.plan_id,
               COALESCE(sp.commission_discount_percent, 0) as plan_commission_discount,
               s.is_open, s.status as store_status, s.user_id as store_owner_id
        FROM products p
        JOIN stores s ON s.id = p.store_id
        LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
        WHERE p.id IN (${placeholders})
      `)
      .bind(...productIds)
      .all();

    const productMap = new Map<string, any>();
    for (const p of dbProducts as any[]) {
      productMap.set(p.id, p);
    }

    const storeGroups = new Map<string, { store: any; items: Array<{ product: any; quantity: number; variation?: string }> }>();

    for (const item of items) {
      const prod = productMap.get(item.product_id);
      if (!prod || !prod.is_active || prod.store_status !== 'active') {
        return { status: 400, data: { error: `O produto "${prod?.name || item.product_id}" não está mais disponível.` } };
      }

      const qty = Math.max(1, parseInt(item.quantity) || 1);
      if (prod.stock_quantity < qty) {
        return { status: 400, data: { error: `Estoque insuficiente para "${prod.name}". Disponível: ${prod.stock_quantity}.` } };
      }

      if (!storeGroups.has(prod.store_real_id)) {
        storeGroups.set(prod.store_real_id, { store: prod, items: [] });
      }
      storeGroups.get(prod.store_real_id)!.items.push({
        product: prod,
        quantity: qty,
        variation: item.selected_variation
      });
    }

    const settingsRows = await db
      .prepare("SELECT key, value FROM platform_settings WHERE key IN ('default_commission_rate', 'asaas_split_enabled', 'pix_key', 'pix_beneficiary')")
      .all<{ key: string; value: string }>();
    const settingsMap: Record<string, string> = {};
    for (const r of settingsRows?.results || []) settingsMap[r.key] = r.value;

    const defaultCommRate = parseFloat(settingsMap.default_commission_rate || '8.0');
    const splitEnabled = settingsMap.asaas_split_enabled === '1';

    let orderTotalItems = 0;
    let orderTotalDelivery = 0;
    const subOrdersToCreate: any[] = [];
    let subOrderIndex = 1;

    for (const [storeId, group] of storeGroups.entries()) {
      let storeSubtotal = 0;
      const subOrderItems: any[] = [];

      for (const item of group.items) {
        const unitPrice =
          item.product.promotional_price && item.product.promotional_price > 0
            ? Number(item.product.promotional_price)
            : Number(item.product.price);
        const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
        storeSubtotal += lineTotal;

        subOrderItems.push({
          id: 'item_' + crypto.randomUUID().slice(0, 10),
          product_id: item.product.id,
          product_name: item.product.name,
          product_image: item.product.image_url,
          product_sku: item.product.sku,
          unit_price: unitPrice,
          quantity: item.quantity,
          subtotal: lineTotal,
          selected_variation: item.variation || null
        });
      }

      let storeDeliveryFee = 0;
      if (delivery_type === 'delivery') {
        if (group.store.free_delivery_minimum && storeSubtotal >= group.store.free_delivery_minimum) {
          storeDeliveryFee = 0;
        } else {
          let customFee: number | null = null;
          if (shipping_address?.neighborhood && group.store.neighborhood_fees_json) {
            try {
              const feesObj =
                typeof group.store.neighborhood_fees_json === 'string'
                  ? JSON.parse(group.store.neighborhood_fees_json)
                  : group.store.neighborhood_fees_json;
              if (feesObj && feesObj[shipping_address.neighborhood] !== undefined) {
                const parsedVal = parseFloat(feesObj[shipping_address.neighborhood]);
                if (!Number.isNaN(parsedVal) && parsedVal >= 0) {
                  customFee = parsedVal;
                }
              }
            } catch {}
          }
          storeDeliveryFee = customFee !== null ? customFee : Number(group.store.delivery_fee_base) || 7.0;
        }
      }

      const planDiscount = Number(group.store.plan_commission_discount || 0);
      const commissionRate =
        group.store.commission_rate_override !== null && group.store.commission_rate_override !== undefined
          ? Number(group.store.commission_rate_override)
          : Math.max(0, Number((defaultCommRate - planDiscount).toFixed(2)));

      const commissionAmount = Number(((storeSubtotal * commissionRate) / 100).toFixed(2));
      const storeNetAmount = Number((storeSubtotal - commissionAmount).toFixed(2));

      orderTotalItems += storeSubtotal;
      orderTotalDelivery += storeDeliveryFee;

      subOrdersToCreate.push({
        store_id: storeId,
        store_name: group.store.store_name,
        store_owner_id: group.store.store_owner_id,
        asaas_wallet_id: group.store.asaas_wallet_id ? String(group.store.asaas_wallet_id).trim() : '',
        index: subOrderIndex++,
        store_subtotal: Number(storeSubtotal.toFixed(2)),
        delivery_fee: storeDeliveryFee,
        commission_rate: commissionRate,
        commission_amount: commissionAmount,
        store_net_amount: storeNetAmount,
        delivery_model: delivery_type === 'pickup' ? 'pickup' : 'store_delivery',
        items: subOrderItems
      });
    }

    let orderDiscount = 0;
    let appliedCoupon: { id: string; code: string } | null = null;
    if (coupon_code && String(coupon_code).trim()) {
      const couponRes = await evaluateCouponForCart(db, {
        rawCode: String(coupon_code),
        storeGroups: subOrdersToCreate.map(s => ({
          storeId: s.store_id,
          subtotal: s.store_subtotal,
          deliveryFee: s.delivery_fee
        })),
        userId: user?.id || null,
        customerEmail: String(customer_email).trim().toLowerCase()
      });
      if (!couponRes.valid || !couponRes.coupon) {
        return { status: 400, data: { error: couponRes.error || 'Cupom inválido.' } };
      }
      orderDiscount = couponRes.discountAmount;
      appliedCoupon = { id: couponRes.coupon.id, code: couponRes.coupon.code };
    }

    const orderGrandTotal = Math.max(0.01, Number((orderTotalItems + orderTotalDelivery - orderDiscount).toFixed(2)));
    const orderId = 'ord_' + crypto.randomUUID().slice(0, 10);
    const orderCode = 'SDC-' + crypto.randomUUID().slice(0, 8).toUpperCase();
    const accessToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
    const accessTokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const asaasConfig = await getAsaasConfig(db);
    const hasAsaasGateway = Boolean(asaasConfig.apiKey && asaasConfig.apiKey.trim().length > 10);

    const splitRules: AsaasSplitRule[] = [];
    if (splitEnabled && hasAsaasGateway) {
      for (const sub of subOrdersToCreate) {
        if (sub.asaas_wallet_id) {
          const netStoreTransfer = Number((sub.store_net_amount + sub.delivery_fee).toFixed(2));
          if (netStoreTransfer > 0) {
            splitRules.push({
              walletId: sub.asaas_wallet_id,
              fixedValue: netStoreTransfer,
              description: `Repasse ${sub.store_name} (${orderCode})`
            });
          }
        }
      }
    }

    if (payment_method === 'credit_card' && !hasAsaasGateway) {
      return {
        status: 400,
        data: {
          error: 'O pagamento por cartão online exige que a chave de API do Asaas esteja configurada no Painel Admin.'
        }
      };
    }

    if (payment_method === 'pix' && !hasAsaasGateway && !String(settingsMap.pix_key || '').trim()) {
      return {
        status: 400,
        data: {
          error: 'Pagamento PIX indisponível no momento: configure o gateway Asaas ou a chave Pix oficial no Painel Admin.'
        }
      };
    }

    // Reserve stock atomically
    const reservedItems: Array<{ product_id: string; product_name: string; quantity: number }> = [];
    const rollbackStock = async () => {
      for (const r of reservedItems) {
        await db.prepare('UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?').bind(r.quantity, r.product_id).run().catch(() => {});
      }
    };

    for (const sub of subOrdersToCreate) {
      for (const item of sub.items) {
        const res = await db
          .prepare('UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ? AND stock_quantity >= ?')
          .bind(item.quantity, item.product_id, item.quantity)
          .run();

        if ((res.meta?.changes ?? 0) === 0) {
          await rollbackStock();
          return {
            status: 409,
            data: { error: `Estoque insuficiente para "${item.product_name}". Atualize seu carrinho e tente novamente.` }
          };
        }
        reservedItems.push({ product_id: item.product_id, product_name: item.product_name, quantity: item.quantity });
      }
    }

    let pixCode = '';
    let pixQrBase64 = '';
    let asaasChargeId: string | null = null;
    let asaasInvoiceUrl: string | null = null;
    let initialPaymentStatus: 'pending' | 'confirmed' =
      payment_method === 'pix' || payment_method === 'credit_card' ? 'pending' : 'confirmed';

    const formattedPhone = formatPhoneBR(customer_phone);

    if (hasAsaasGateway && (payment_method === 'pix' || payment_method === 'credit_card')) {
      const asaas = new AsaasService(asaasConfig);
      try {
        if (payment_method === 'pix') {
          const pixRes = await asaas.createPixCharge({
            orderId: orderCode,
            amount: orderGrandTotal,
            description: `Pedido ${orderCode} - Shop da Cidade`,
            customer: {
              name: String(customer_name).trim(),
              email: String(customer_email).trim().toLowerCase(),
              phone: formattedPhone,
              cpfCnpj: customer_cpf_cnpj ? normalizeDigits(customer_cpf_cnpj) : undefined
            },
            split: splitRules.length > 0 ? splitRules : undefined
          });
          asaasChargeId = pixRes.chargeId;
          asaasInvoiceUrl = pixRes.invoiceUrl || null;
          pixCode = pixRes.pixCode || '';
          pixQrBase64 = pixRes.pixQrBase64 || (await generateLocalPixQrDataUrl(pixCode));
        } else if (payment_method === 'credit_card') {
          const originUrl = req.origin || 'https://shopdacidade.pages.dev';
          const cardRes = await asaas.createCardCharge({
            orderId: orderCode,
            amount: orderGrandTotal,
            description: `Pedido ${orderCode} - Shop da Cidade`,
            customer: {
              name: String(customer_name).trim(),
              email: String(customer_email).trim().toLowerCase(),
              phone: formattedPhone,
              cpfCnpj: normalizeDigits(customer_cpf_cnpj),
              postalCode: shipping_address?.zip_code || '68537000',
              addressNumber: shipping_address?.number || 'S/N'
            },
            installments: Math.max(1, Math.min(12, Number(installments) || 1)),
            split: splitRules.length > 0 ? splitRules : undefined,
            callbackUrl: `${originUrl}/pedido/${orderCode}`
          });
          asaasChargeId = cardRes.chargeId;
          asaasInvoiceUrl = cardRes.invoiceUrl || null;
          if (cardRes.status === 'CONFIRMED' || cardRes.status === 'RECEIVED') {
            initialPaymentStatus = 'confirmed';
          }
        }
      } catch (asaasErr: any) {
        await rollbackStock();
        return {
          status: 400,
          data: {
            error: asaasErr?.message || 'Não foi possível processar a cobrança no gateway Asaas. Verifique os dados informados.'
          }
        };
      }
    } else if (payment_method === 'pix') {
      const pixKey = String(settingsMap.pix_key || '').trim();
      const beneficiaryName = String(settingsMap.pix_beneficiary || '').trim() || 'SHOP DA CIDADE';
      pixCode = generatePixPayload(pixKey, beneficiaryName, 'CANAA DOS CARAJAS', orderGrandTotal, orderCode);
      pixQrBase64 = await generateLocalPixQrDataUrl(pixCode);
    }

    if (appliedCoupon) {
      const claimRes = await db
        .prepare('UPDATE coupons SET used_count = used_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND is_active = 1 AND (usage_limit IS NULL OR used_count < usage_limit)')
        .bind(appliedCoupon.id)
        .run();
      if ((claimRes.meta?.changes ?? 0) === 0) {
        await rollbackStock();
        return { status: 409, data: { error: 'Este cupom esgotou o limite de usos. Remova o cupom e tente novamente.' } };
      }
    }

    await db
      .prepare(`
        INSERT INTO orders (
          id, order_code, user_id, customer_name, customer_email, customer_phone, customer_cpf_cnpj,
          delivery_type, shipping_address_json, payment_method, payment_status,
          asaas_charge_id, asaas_invoice_url, pix_code, pix_qr_base64,
          total_items, total_delivery_fee, total_discount, total_amount, coupon_code, notes,
          access_token, access_token_expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        orderId,
        orderCode,
        user?.id || null,
        String(customer_name).trim(),
        String(customer_email).trim().toLowerCase(),
        formattedPhone,
        customer_cpf_cnpj ? normalizeDigits(customer_cpf_cnpj) : null,
        delivery_type,
        JSON.stringify(shipping_address || null),
        payment_method,
        initialPaymentStatus,
        asaasChargeId,
        asaasInvoiceUrl,
        pixCode || null,
        pixQrBase64 || null,
        Number(orderTotalItems.toFixed(2)),
        Number(orderTotalDelivery.toFixed(2)),
        Number(orderDiscount.toFixed(2)),
        orderGrandTotal,
        appliedCoupon?.code || null,
        notes || null,
        accessToken,
        accessTokenExpiresAt
      )
      .run();

    if (appliedCoupon) {
      await db
        .prepare('INSERT INTO coupon_usages (id, coupon_id, order_id, user_id, discount_amount) VALUES (?, ?, ?, ?, ?)')
        .bind('cu_' + crypto.randomUUID().slice(0, 10), appliedCoupon.id, orderId, user?.id || null, Number(orderDiscount.toFixed(2)))
        .run()
        .catch(() => {});
    }

    for (const sub of subOrdersToCreate) {
      const subOrderId = 'subord_' + crypto.randomUUID().slice(0, 10);
      const subOrderCode = `${orderCode}-${sub.index}`;
      const subInitialStatus = initialPaymentStatus === 'confirmed' ? 'preparing' : 'pending';
      let splitNote: string | null = null;
      if (hasAsaasGateway && (payment_method === 'pix' || payment_method === 'credit_card')) {
        if (!splitEnabled) {
          splitNote = 'Split automático Asaas pendente de ativação no Painel Admin';
        } else if (!sub.asaas_wallet_id) {
          splitNote = 'Repasse manual pendente: loja sem Wallet ID Asaas configurado';
        } else {
          splitNote = 'Split automático Asaas aplicado';
        }
      }

      await db
        .prepare(`
          INSERT INTO sub_orders (
            id, sub_order_code, order_id, store_id, status, delivery_model,
            store_subtotal, delivery_fee, commission_rate, commission_amount,
            store_net_amount, courier_fee, tracking_notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .bind(
          subOrderId,
          subOrderCode,
          orderId,
          sub.store_id,
          subInitialStatus,
          sub.delivery_model,
          sub.store_subtotal,
          sub.delivery_fee,
          sub.commission_rate,
          sub.commission_amount,
          sub.store_net_amount,
          sub.delivery_fee,
          splitNote
        )
        .run();

      for (const item of sub.items) {
        await db
          .prepare(`
            INSERT INTO order_items (
              id, sub_order_id, product_id, product_name, product_image,
              product_sku, unit_price, quantity, subtotal, selected_variation
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .bind(
            item.id,
            subOrderId,
            item.product_id,
            item.product_name,
            item.product_image,
            item.product_sku,
            item.unit_price,
            item.quantity,
            item.subtotal,
            item.selected_variation
          )
          .run();
      }
    }

    // Notify each merchant owner + customer
    for (const sub of subOrdersToCreate) {
      await createNotification(db, {
        userId: sub.store_owner_id,
        title: `Novo pedido ${orderCode}`,
        message: `${String(customer_name).trim()} fez um pedido de R$ ${sub.store_subtotal.toFixed(2).replace('.', ',')} na loja ${sub.store_name}.`,
        linkUrl: '/merchant'
      });
    }
    if (user?.id) {
      await createNotification(db, {
        userId: user.id,
        title: `Pedido ${orderCode} recebido!`,
        message: `Total de R$ ${orderGrandTotal.toFixed(2).replace('.', ',')}. Acompanhe o status em Meus Pedidos.`,
        linkUrl: `/pedido/${orderCode}`
      });
    }
    await sendOrderEmailIfConfigured({
      to: String(customer_email).trim().toLowerCase(),
      subject: `Pedido ${orderCode} confirmado no Shop da Cidade`,
      text: `Recebemos o seu pedido ${orderCode} no valor de R$ ${orderGrandTotal.toFixed(2).replace('.', ',')}. Obrigado por comprar no comércio local!`
    });

    const orderCookie = buildCookieHeader(`${ORDER_COOKIE_PREFIX}${orderCode}`, accessToken, {
      maxAgeSeconds: 7 * 24 * 60 * 60,
      isHttps: Boolean(req.isHttps),
      host: req.host,
      origin: req.origin
    });

    return {
      status: 201,
      setCookies: [orderCookie],
      data: {
        success: true,
        orderId,
        orderCode,
        totalItems: Number(orderTotalItems.toFixed(2)),
        totalDeliveryFee: Number(orderTotalDelivery.toFixed(2)),
        totalDiscount: Number(orderDiscount.toFixed(2)),
        couponCode: appliedCoupon?.code || null,
        totalAmount: orderGrandTotal,
        paymentMethod: payment_method,
        paymentStatus: initialPaymentStatus,
        paymentGateway: hasAsaasGateway ? 'asaas' : 'local_pix',
        asaasChargeId,
        invoiceUrl: asaasInvoiceUrl,
        pixCode,
        pixQrBase64,
        splitEnabled,
        splitAppliedCount: splitRules.length,
        subOrdersCount: subOrdersToCreate.length
      }
    };
  }

  // GET /api/orders/my-orders
  if (method === 'GET' && path === '/api/orders/my-orders') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const { results: orders } = await db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
      .bind(user.id)
      .all();

    for (const ord of orders as any[]) {
      const { results: subOrders } = await db
        .prepare(`
          SELECT so.*, s.name as store_name, s.slug as store_slug, s.phone as store_phone
          FROM sub_orders so
          JOIN stores s ON s.id = so.store_id
          WHERE so.order_id = ?
        `)
        .bind(ord.id)
        .all();

      for (const so of subOrders as any[]) {
        const items = await db.prepare('SELECT * FROM order_items WHERE sub_order_id = ?').bind(so.id).all();
        so.items = items.results;
      }
      ord.sub_orders = subOrders;
      delete ord.access_token;
      delete ord.access_token_expires_at;
      delete ord.customer_cpf_cnpj;
    }

    return { status: 200, data: { orders } };
  }

  // GET /api/orders/guest-orders (Returns only orders authenticated by valid HttpOnly order cookies in this browser)
  if (method === 'GET' && path === '/api/orders/guest-orders') {
    const cookies = req.cookies || {};
    const cookieEntries: Array<{ code: string; token: string }> = [];
    for (const [key, value] of Object.entries(cookies)) {
      if (key.startsWith(ORDER_COOKIE_PREFIX) && value) {
        const code = key.slice(ORDER_COOKIE_PREFIX.length).trim();
        if (/^[a-zA-Z0-9_-]+$/.test(code)) {
          cookieEntries.push({ code, token: String(value) });
        }
      }
    }

    if (cookieEntries.length === 0) {
      return { status: 200, headers: { 'Cache-Control': 'private, no-store' }, data: { orders: [] } };
    }

    const limitedEntries = cookieEntries.slice(0, 20);
    const tokenByCode = new Map(limitedEntries.map(e => [e.code, e.token]));
    const codes = limitedEntries.map(e => e.code);
    const placeholders = codes.map(() => '?').join(',');

    const { results: rawOrders } = await db
      .prepare(`SELECT * FROM orders WHERE order_code IN (${placeholders}) ORDER BY created_at DESC`)
      .bind(...codes)
      .all<any>();

    const validOrders: any[] = [];
    for (const ord of rawOrders || []) {
      const providedToken = tokenByCode.get(ord.order_code);
      const tokenNotExpired =
        !ord.access_token_expires_at || new Date(ord.access_token_expires_at).getTime() > Date.now();
      if (!ord.access_token || !providedToken || !tokenNotExpired || !constantTimeEqual(providedToken, String(ord.access_token))) {
        continue;
      }

      const { results: subOrders } = await db
        .prepare(`
          SELECT so.*, s.name as store_name, s.slug as store_slug, s.phone as store_phone
          FROM sub_orders so
          JOIN stores s ON s.id = so.store_id
          WHERE so.order_id = ?
        `)
        .bind(ord.id)
        .all();

      for (const so of subOrders as any[]) {
        const items = await db.prepare('SELECT * FROM order_items WHERE sub_order_id = ?').bind(so.id).all();
        so.items = items.results;
      }
      ord.sub_orders = subOrders;
      delete ord.access_token;
      delete ord.access_token_expires_at;
      delete ord.customer_cpf_cnpj;
      validOrders.push(ord);
    }

    return { status: 200, headers: { 'Cache-Control': 'private, no-store' }, data: { orders: validOrders } };
  }

  // POST /api/orders/lookup (Recover a guest order using order_code + exact email, sets a fresh 7-day HttpOnly cookie)
  if (method === 'POST' && path === '/api/orders/lookup') {
    const rl = await checkEndpointRateLimit(db, 'order_lookup', ip, 10, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas tentativas em sequência. Aguarde um minuto e tente novamente.' } };
    }

    const rawCode = String(body?.orderCode || '').trim().toUpperCase();
    const rawEmail = String(body?.email || '').trim().toLowerCase();

    if (!rawCode || !isValidEmail(rawEmail)) {
      return { status: 400, data: { error: 'Informe o código do pedido e o e-mail usado na compra.' } };
    }

    const order = await db
      .prepare('SELECT * FROM orders WHERE UPPER(order_code) = ?')
      .bind(rawCode)
      .first<any>();

    if (!order || !constantTimeEqual(String(order.customer_email || '').trim().toLowerCase(), rawEmail)) {
      return { status: 404, data: { error: 'Não encontramos um pedido com esse código e e-mail.' } };
    }

    let accessToken = order.access_token ? String(order.access_token) : '';
    const tokenExpired =
      order.access_token_expires_at && new Date(order.access_token_expires_at).getTime() <= Date.now();
    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    if (!accessToken || tokenExpired) {
      accessToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
      await db
        .prepare('UPDATE orders SET access_token = ?, access_token_expires_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .bind(accessToken, newExpiresAt, order.id)
        .run();
    } else {
      await db
        .prepare('UPDATE orders SET access_token_expires_at = ? WHERE id = ?')
        .bind(newExpiresAt, order.id)
        .run();
    }

    const orderCookie = buildCookieHeader(`${ORDER_COOKIE_PREFIX}${order.order_code}`, accessToken, {
      maxAgeSeconds: 7 * 24 * 60 * 60,
      isHttps: Boolean(req.isHttps),
      host: req.host,
      origin: req.origin
    });

    return {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
      setCookies: [orderCookie],
      data: { success: true, orderCode: order.order_code }
    };
  }

  // GET /api/orders/:code (Protected by owner, store owner, 2FA-verified admin, or short-lived HttpOnly order cookie)
  const orderCodeMatch = path.match(/^\/api\/orders\/([a-zA-Z0-9_-]+)$/);
  if (method === 'GET' && orderCodeMatch) {
    const code = orderCodeMatch[1];
    const order = await db.prepare('SELECT * FROM orders WHERE order_code = ? OR id = ?').bind(code, code).first<any>();

    if (!order) {
      return { status: 404, data: { error: 'Pedido não encontrado.' } };
    }

    const { results: subOrders } = await db
      .prepare(`
        SELECT so.*, s.name as store_name, s.slug as store_slug, s.phone as store_phone,
               s.neighborhood as store_neighborhood, s.whatsapp as store_whatsapp,
               s.delivery_time_min as store_delivery_time, s.user_id as store_owner_id
        FROM sub_orders so
        JOIN stores s ON s.id = so.store_id
        WHERE so.order_id = ?
      `)
      .bind(order.id)
      .all<any>();

    const cookieToken = req.cookies?.[`${ORDER_COOKIE_PREFIX}${order.order_code}`];
    const providedToken = cookieToken || headers?.['x-order-token'] || query?.t;
    const tokenNotExpired =
      !order.access_token_expires_at || new Date(order.access_token_expires_at).getTime() > Date.now();

    const isAdmin = Boolean(user && (user.role === 'admin' || user.role === 'superadmin') && user.two_factor_enabled);
    const isCustomerOwner = Boolean(user && order.user_id && order.user_id === user.id);
    const isStoreOwner = Boolean(user && user.two_factor_enabled && (subOrders || []).some((so: any) => so.store_owner_id === user.id));
    const hasValidAccessToken = Boolean(
      order.access_token &&
        providedToken &&
        tokenNotExpired &&
        constantTimeEqual(String(providedToken), String(order.access_token))
    );

    if (!isAdmin && !isCustomerOwner && !isStoreOwner && !hasValidAccessToken) {
      return {
        status: 403,
        data: { error: 'Acesso restrito. Entre na sua conta para acompanhar este pedido.' }
      };
    }

    for (const so of subOrders as any[]) {
      const items = await db.prepare('SELECT * FROM order_items WHERE sub_order_id = ?').bind(so.id).all();
      so.items = items.results;
      delete so.store_owner_id;

      const delivery = await db.prepare('SELECT * FROM deliveries WHERE sub_order_id = ?').bind(so.id).first();
      so.delivery = delivery;
    }

    delete order.access_token;
    delete order.access_token_expires_at;
    delete order.customer_cpf_cnpj;
    order.sub_orders = subOrders;
    return { status: 200, headers: { 'Cache-Control': 'private, no-store' }, data: { order } };
  }

  // POST /api/orders/:code/confirm-pix (Admin + 2FA only)
  const pixConfirmMatch = path.match(/^\/api\/orders\/([a-zA-Z0-9_-]+)\/confirm-pix$/);
  if (method === 'POST' && pixConfirmMatch) {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) return check.response;

    const code = pixConfirmMatch[1];
    const order = await db.prepare('SELECT * FROM orders WHERE order_code = ? OR id = ?').bind(code, code).first<any>();

    if (!order) {
      return { status: 404, data: { error: 'Pedido não encontrado.' } };
    }

    await db.prepare("UPDATE orders SET payment_status = 'confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(order.id).run();
    await db
      .prepare("UPDATE sub_orders SET status = 'preparing', updated_at = CURRENT_TIMESTAMP WHERE order_id = ? AND status = 'pending'")
      .bind(order.id)
      .run();

    try {
      await db
        .prepare(`
          INSERT INTO audit_logs (id, user_name, action, entity_type, entity_id, details_json, created_at)
          VALUES (?, ?, 'MANUAL_PIX_CONFIRM', 'order', ?, ?, CURRENT_TIMESTAMP)
        `)
        .bind(
          'log_' + crypto.randomUUID().slice(0, 8),
          user!.name || user!.email,
          order.id,
          JSON.stringify({ confirmedBy: user!.email, userRole: user!.role, orderCode: order.order_code })
        )
        .run();
    } catch (_) {}

    return { status: 200, data: { success: true, message: 'Pagamento PIX confirmado com sucesso pelo administrador! Lojas notificadas.' } };
  }

  return null;
}
