// Shop da Cidade - Community Routes (Reviews, Notifications, Favorites, Coupons)
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { createNotification } from '../services/notify';
import { checkEndpointRateLimit, extractClientIp } from '../utils/httpSecurity';

export interface CouponEvaluationResult {
  valid: boolean;
  error?: string;
  coupon?: {
    id: string;
    code: string;
    description: string;
    discount_type: 'percent' | 'fixed' | 'free_shipping';
    discount_value: number;
    min_order_amount: number;
    max_discount_amount: number | null;
    store_id: string | null;
    store_name?: string | null;
    first_purchase_only: boolean;
  };
  discountAmount: number;
  freeShipping: boolean;
}

export function normalizeCouponCode(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export async function evaluateCouponForCart(
  db: DatabaseAdapter,
  params: {
    rawCode: string;
    storeGroups: Array<{ storeId: string; subtotal: number; deliveryFee: number }>;
    userId?: string | null;
    customerEmail?: string | null;
  }
): Promise<CouponEvaluationResult> {
  const code = normalizeCouponCode(params.rawCode);
  if (!code) {
    return { valid: false, error: 'Informe um código de cupom válido.', discountAmount: 0, freeShipping: false };
  }

  const coupon = await db
    .prepare(`
      SELECT c.*, s.name as store_name
      FROM coupons c
      LEFT JOIN stores s ON s.id = c.store_id
      WHERE UPPER(c.code) = ?
    `)
    .bind(code)
    .first<any>();

  if (!coupon || !coupon.is_active) {
    return { valid: false, error: 'Cupom não encontrado ou inativo.', discountAmount: 0, freeShipping: false };
  }

  if (coupon.expires_at) {
    const expMs = new Date(coupon.expires_at).getTime();
    if (!Number.isNaN(expMs) && expMs < Date.now()) {
      return { valid: false, error: 'Este cupom já expirou.', discountAmount: 0, freeShipping: false };
    }
  }

  if (coupon.usage_limit !== null && coupon.usage_limit !== undefined && Number(coupon.used_count || 0) >= Number(coupon.usage_limit)) {
    return { valid: false, error: 'Este cupom atingiu o limite máximo de usos.', discountAmount: 0, freeShipping: false };
  }

  if (coupon.first_purchase_only) {
    let priorOrders = 0;
    if (params.userId) {
      const row = await db
        .prepare("SELECT COUNT(*) as total FROM orders WHERE user_id = ? AND payment_status != 'refunded'")
        .bind(params.userId)
        .first<{ total: number }>();
      priorOrders = Number(row?.total || 0);
    } else if (params.customerEmail) {
      const row = await db
        .prepare("SELECT COUNT(*) as total FROM orders WHERE LOWER(customer_email) = ? AND payment_status != 'refunded'")
        .bind(params.customerEmail.trim().toLowerCase())
        .first<{ total: number }>();
      priorOrders = Number(row?.total || 0);
    }
    if (priorOrders > 0) {
      return { valid: false, error: 'Este cupom é válido apenas para a primeira compra.', discountAmount: 0, freeShipping: false };
    }
  }

  const eligibleGroups = coupon.store_id
    ? params.storeGroups.filter(g => g.storeId === coupon.store_id)
    : params.storeGroups;

  if (eligibleGroups.length === 0) {
    return {
      valid: false,
      error: `Este cupom é exclusivo para a loja ${coupon.store_name || 'parceira'}.`,
      discountAmount: 0,
      freeShipping: false
    };
  }

  const eligibleSubtotal = Number(eligibleGroups.reduce((acc, g) => acc + g.subtotal, 0).toFixed(2));
  const eligibleDelivery = Number(eligibleGroups.reduce((acc, g) => acc + g.deliveryFee, 0).toFixed(2));
  const minAmount = Number(coupon.min_order_amount || 0);

  if (minAmount > 0 && eligibleSubtotal < minAmount) {
    return {
      valid: false,
      error: `Pedido mínimo de R$ ${minAmount.toFixed(2).replace('.', ',')} para usar este cupom.`,
      discountAmount: 0,
      freeShipping: false
    };
  }

  let discountAmount = 0;
  let freeShipping = false;

  if (coupon.discount_type === 'free_shipping') {
    freeShipping = true;
    discountAmount = eligibleDelivery;
  } else if (coupon.discount_type === 'fixed') {
    discountAmount = Math.min(eligibleSubtotal, Math.max(0, Number(coupon.discount_value || 0)));
  } else {
    const pct = Math.min(90, Math.max(0, Number(coupon.discount_value || 0)));
    discountAmount = (eligibleSubtotal * pct) / 100;
    if (coupon.max_discount_amount !== null && coupon.max_discount_amount !== undefined) {
      discountAmount = Math.min(discountAmount, Math.max(0, Number(coupon.max_discount_amount)));
    }
    discountAmount = Math.min(eligibleSubtotal, discountAmount);
  }

  discountAmount = Number(discountAmount.toFixed(2));

  return {
    valid: true,
    discountAmount,
    freeShipping,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      description: coupon.description || '',
      discount_type: coupon.discount_type,
      discount_value: Number(coupon.discount_value || 0),
      min_order_amount: minAmount,
      max_discount_amount:
        coupon.max_discount_amount !== null && coupon.max_discount_amount !== undefined
          ? Number(coupon.max_discount_amount)
          : null,
      store_id: coupon.store_id || null,
      store_name: coupon.store_name || null,
      first_purchase_only: Boolean(coupon.first_purchase_only)
    }
  };
}

async function recalculateProviderRating(db: DatabaseAdapter, providerId: string) {
  const stats = await db
    .prepare(`
      SELECT ROUND(AVG(rating), 1) as avg_rating, COUNT(*) as total
      FROM reviews
      WHERE target_type = 'provider' AND target_id = ? AND is_published = 1
    `)
    .bind(providerId)
    .first<{ avg_rating: number | null; total: number }>();

  await db
    .prepare('UPDATE service_providers SET rating_average = ?, total_reviews = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .bind(stats?.avg_rating ?? 5.0, Number(stats?.total || 0), providerId)
    .run();
}

export async function handleCommunityRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, query, body, user, headers } = req;
  const ip = req.clientIp || extractClientIp(headers || {});

  // ==================== REVIEWS ====================

  // GET /api/reviews?target_type=store|product|provider&target_id=...
  if (method === 'GET' && path === '/api/reviews') {
    const rl = await checkEndpointRateLimit(db, 'pub_reviews', ip, 120, 60);
    if (!rl.allowed) return { status: 429, data: { error: 'Muitas requisições.' } };

    const targetType = String(query?.target_type || '').trim();
    const targetId = String(query?.target_id || '').trim();
    if (!['store', 'product', 'provider'].includes(targetType) || !targetId) {
      return { status: 400, data: { error: 'Parâmetros target_type e target_id inválidos.' } };
    }

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(30, Math.max(1, Number(query?.limit) || 10));
    const offset = (page - 1) * limit;

    const [listRes, statsRes, distRes] = await Promise.all([
      db
        .prepare(`
          SELECT r.id, r.target_type, r.target_id, r.rating, r.comment, r.is_verified, r.created_at,
                 u.name as user_name
          FROM reviews r
          LEFT JOIN users u ON u.id = r.user_id
          WHERE r.target_type = ? AND r.target_id = ? AND r.is_published = 1
          ORDER BY r.created_at DESC
          LIMIT ? OFFSET ?
        `)
        .bind(targetType, targetId, limit, offset)
        .all(),
      db
        .prepare(`
          SELECT ROUND(AVG(rating), 1) as average, COUNT(*) as total
          FROM reviews
          WHERE target_type = ? AND target_id = ? AND is_published = 1
        `)
        .bind(targetType, targetId)
        .first<{ average: number | null; total: number }>(),
      db
        .prepare(`
          SELECT rating, COUNT(*) as count
          FROM reviews
          WHERE target_type = ? AND target_id = ? AND is_published = 1
          GROUP BY rating
        `)
        .bind(targetType, targetId)
        .all<{ rating: number; count: number }>()
    ]);

    const distribution: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const row of distRes.results || []) {
      if (row.rating >= 1 && row.rating <= 5) distribution[row.rating] = Number(row.count || 0);
    }

    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=30' },
      data: {
        reviews: (listRes.results || []).map((r: any) => ({
          ...r,
          user_name: r.user_name ? String(r.user_name).split(' ').slice(0, 2).join(' ') : 'Cliente'
        })),
        average: Number(statsRes?.average || 0),
        total: Number(statsRes?.total || 0),
        distribution,
        page,
        limit
      }
    };
  }

  // GET /api/reviews/my-pending
  if (method === 'GET' && path === '/api/reviews/my-pending') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const { results: deliveredSubOrders } = await db
      .prepare(`
        SELECT so.id as sub_order_id, so.store_id, so.sub_order_code, o.order_code,
               s.name as store_name, s.slug as store_slug, s.logo_url as store_logo
        FROM sub_orders so
        JOIN orders o ON o.id = so.order_id
        JOIN stores s ON s.id = so.store_id
        WHERE o.user_id = ? AND so.status = 'delivered'
        ORDER BY so.updated_at DESC
        LIMIT 20
      `)
      .bind(user.id)
      .all<any>();

    const { results: existingReviews } = await db
      .prepare('SELECT target_type, target_id, order_or_service_id FROM reviews WHERE user_id = ?')
      .bind(user.id)
      .all<{ target_type: string; target_id: string; order_or_service_id: string | null }>();

    const reviewedKey = new Set(
      (existingReviews || []).map(r => `${r.target_type}:${r.target_id}:${r.order_or_service_id || ''}`)
    );

    const pendingStores: any[] = [];
    for (const so of deliveredSubOrders || []) {
      if (!reviewedKey.has(`store:${so.store_id}:${so.sub_order_id}`)) {
        pendingStores.push({
          target_type: 'store',
          target_id: so.store_id,
          order_or_service_id: so.sub_order_id,
          title: so.store_name,
          subtitle: `Pedido ${so.order_code}`,
          image_url: so.store_logo,
          slug: so.store_slug
        });
      }
    }

    return { status: 200, data: { pending: pendingStores } };
  }

  // POST /api/reviews
  if (method === 'POST' && path === '/api/reviews') {
    if (!user) return { status: 401, data: { error: 'Entre na sua conta para enviar uma avaliação.' } };

    const rl = await checkEndpointRateLimit(db, 'create_review', user.id, 15, 60);
    if (!rl.allowed) return { status: 429, data: { error: 'Muitas avaliações enviadas em seguida. Aguarde um minuto.' } };

    const { target_type, target_id, order_or_service_id, rating, comment } = body || {};
    const numRating = Math.round(Number(rating));
    if (!['store', 'product', 'provider'].includes(target_type) || !target_id) {
      return { status: 400, data: { error: 'Destino da avaliação inválido.' } };
    }
    if (Number.isNaN(numRating) || numRating < 1 || numRating > 5) {
      return { status: 400, data: { error: 'Escolha uma nota entre 1 e 5 estrelas.' } };
    }
    const cleanComment = String(comment || '').trim().slice(0, 600);

    // Check target exists & get owner user_id for notification
    let ownerUserId: string | null = null;
    let targetLabel = '';
    let linkUrl = '/';
    if (target_type === 'store') {
      const store = await db.prepare('SELECT id, name, slug, user_id FROM stores WHERE id = ?').bind(target_id).first<any>();
      if (!store) return { status: 404, data: { error: 'Loja não encontrada.' } };
      ownerUserId = store.user_id;
      targetLabel = store.name;
      linkUrl = `/loja/${store.slug}`;
    } else if (target_type === 'product') {
      const prod = await db
        .prepare('SELECT p.id, p.name, p.slug, s.user_id FROM products p JOIN stores s ON s.id = p.store_id WHERE p.id = ?')
        .bind(target_id)
        .first<any>();
      if (!prod) return { status: 404, data: { error: 'Produto não encontrado.' } };
      ownerUserId = prod.user_id;
      targetLabel = prod.name;
      linkUrl = `/produto/${prod.slug}`;
    } else {
      const prov = await db.prepare('SELECT id, business_name, slug, user_id FROM service_providers WHERE id = ?').bind(target_id).first<any>();
      if (!prov) return { status: 404, data: { error: 'Prestador não encontrado.' } };
      ownerUserId = prov.user_id;
      targetLabel = prov.business_name;
      linkUrl = `/prestador/${prov.slug}`;
    }

    if (ownerUserId === user.id) {
      return { status: 400, data: { error: 'Você não pode avaliar o seu próprio negócio.' } };
    }

    // Check verified purchase / schedule
    let isVerified = 0;
    if (target_type === 'store') {
      const row = await db
        .prepare(`
          SELECT so.id FROM sub_orders so
          JOIN orders o ON o.id = so.order_id
          WHERE o.user_id = ? AND so.store_id = ? AND so.status = 'delivered'
          LIMIT 1
        `)
        .bind(user.id, target_id)
        .first();
      isVerified = row ? 1 : 0;
    } else if (target_type === 'product') {
      const row = await db
        .prepare(`
          SELECT oi.id FROM order_items oi
          JOIN sub_orders so ON so.id = oi.sub_order_id
          JOIN orders o ON o.id = so.order_id
          WHERE o.user_id = ? AND oi.product_id = ? AND so.status = 'delivered'
          LIMIT 1
        `)
        .bind(user.id, target_id)
        .first();
      isVerified = row ? 1 : 0;
    } else {
      const row = await db
        .prepare(`
          SELECT id FROM service_schedules
          WHERE user_id = ? AND provider_id = ? AND status = 'completed'
          LIMIT 1
        `)
        .bind(user.id, target_id)
        .first();
      isVerified = row ? 1 : 0;
    }

    const refId = order_or_service_id ? String(order_or_service_id).trim().slice(0, 80) : null;
    const dup = refId
      ? await db
          .prepare('SELECT id FROM reviews WHERE user_id = ? AND target_type = ? AND target_id = ? AND order_or_service_id = ?')
          .bind(user.id, target_type, target_id, refId)
          .first()
      : await db
          .prepare('SELECT id FROM reviews WHERE user_id = ? AND target_type = ? AND target_id = ? AND order_or_service_id IS NULL')
          .bind(user.id, target_type, target_id)
          .first();

    if (dup) {
      return { status: 409, data: { error: 'Você já enviou uma avaliação para este item.' } };
    }

    const reviewId = 'rev_' + crypto.randomUUID().slice(0, 10);
    await db
      .prepare(`
        INSERT INTO reviews (id, user_id, target_type, target_id, order_or_service_id, rating, comment, is_verified, is_published)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
      `)
      .bind(reviewId, user.id, target_type, target_id, refId, numRating, cleanComment || null, isVerified)
      .run();

    if (target_type === 'provider') {
      await recalculateProviderRating(db, target_id);
    }

    await createNotification(db, {
      userId: ownerUserId,
      title: `Nova avaliação (${numRating}★)`,
      message: `${user.name.split(' ')[0]} avaliou ${targetLabel}${cleanComment ? `: "${cleanComment.slice(0, 90)}"` : '.'}`,
      linkUrl
    });

    const stats = await db
      .prepare('SELECT ROUND(AVG(rating), 1) as average, COUNT(*) as total FROM reviews WHERE target_type = ? AND target_id = ? AND is_published = 1')
      .bind(target_type, target_id)
      .first<{ average: number; total: number }>();

    return {
      status: 201,
      data: {
        success: true,
        review: {
          id: reviewId,
          target_type,
          target_id,
          rating: numRating,
          comment: cleanComment || null,
          is_verified: isVerified,
          user_name: user.name.split(' ').slice(0, 2).join(' '),
          created_at: new Date().toISOString()
        },
        average: Number(stats?.average || numRating),
        total: Number(stats?.total || 1)
      }
    };
  }

  // ==================== NOTIFICATIONS ====================

  // GET /api/notifications
  if (method === 'GET' && path === '/api/notifications') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const [listRes, countRes] = await Promise.all([
      db
        .prepare(`
          SELECT id, title, message, link_url, is_read, created_at
          FROM notifications
          WHERE user_id = ?
          ORDER BY created_at DESC
          LIMIT 30
        `)
        .bind(user.id)
        .all(),
      db
        .prepare('SELECT COUNT(*) as unread FROM notifications WHERE user_id = ? AND is_read = 0')
        .bind(user.id)
        .first<{ unread: number }>()
    ]);

    return {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
      data: {
        notifications: listRes.results || [],
        unreadCount: Number(countRes?.unread || 0)
      }
    };
  }

  // POST /api/notifications/read-all
  if (method === 'POST' && path === '/api/notifications/read-all') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').bind(user.id).run();
    return { status: 200, data: { success: true } };
  }

  // PATCH /api/notifications/:id/read
  const notifReadMatch = path.match(/^\/api\/notifications\/([a-zA-Z0-9_-]+)\/read$/);
  if (method === 'PATCH' && notifReadMatch) {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const notifId = notifReadMatch[1];
    await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').bind(notifId, user.id).run();
    return { status: 200, data: { success: true } };
  }

  // ==================== FAVORITES ====================

  // GET /api/favorites
  if (method === 'GET' && path === '/api/favorites') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const { results: rawFavs } = await db
      .prepare('SELECT target_type, target_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC')
      .bind(user.id)
      .all<{ target_type: string; target_id: string; created_at: string }>();

    const storeIds = (rawFavs || []).filter(f => f.target_type === 'store').map(f => f.target_id);
    const productIds = (rawFavs || []).filter(f => f.target_type === 'product').map(f => f.target_id);
    const providerIds = (rawFavs || []).filter(f => f.target_type === 'provider').map(f => f.target_id);

    const [storesRes, productsRes, providersRes] = await Promise.all([
      storeIds.length
        ? db
            .prepare(`
              SELECT s.id, s.name, s.slug, s.logo_url, s.banner_url, s.category, s.neighborhood,
                     s.delivery_fee_base, s.delivery_time_min, s.is_open, s.opening_hours_json,
                     (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.target_type = 'store' AND r.target_id = s.id AND r.is_published = 1) as rating
              FROM stores s
              WHERE s.id IN (${storeIds.map(() => '?').join(',')}) AND s.status = 'active'
            `)
            .bind(...storeIds)
            .all()
        : Promise.resolve({ results: [] }),
      productIds.length
        ? db
            .prepare(`
              SELECT p.id, p.store_id, p.name, p.slug, p.image_url, p.price, p.promotional_price,
                     p.stock_quantity, s.name as store_name, s.slug as store_slug,
                     (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.target_type = 'product' AND r.target_id = p.id AND r.is_published = 1) as rating
              FROM products p
              JOIN stores s ON s.id = p.store_id
              WHERE p.id IN (${productIds.map(() => '?').join(',')}) AND p.is_active = 1 AND s.status = 'active'
            `)
            .bind(...productIds)
            .all()
        : Promise.resolve({ results: [] }),
      providerIds.length
        ? db
            .prepare(`
              SELECT sp.id, sp.business_name, sp.slug, sp.photo_url, sp.specialty, sp.starting_price,
                     sp.rating_average, sp.total_reviews, sc.name as category_name
              FROM service_providers sp
              LEFT JOIN service_categories sc ON sc.id = sp.category_id
              WHERE sp.id IN (${providerIds.map(() => '?').join(',')}) AND sp.is_approved = 1
            `)
            .bind(...providerIds)
            .all()
        : Promise.resolve({ results: [] })
    ]);

    return {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
      data: {
        ids: {
          store: storeIds,
          product: productIds,
          provider: providerIds
        },
        stores: storesRes.results || [],
        products: productsRes.results || [],
        providers: providersRes.results || []
      }
    };
  }

  // POST /api/favorites/toggle
  if (method === 'POST' && path === '/api/favorites/toggle') {
    if (!user) return { status: 401, data: { error: 'Entre na sua conta para salvar favoritos.' } };

    const { target_type, target_id } = body || {};
    if (!['store', 'product', 'provider'].includes(target_type) || !target_id) {
      return { status: 400, data: { error: 'Item inválido para favoritar.' } };
    }

    const existing = await db
      .prepare('SELECT id FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?')
      .bind(user.id, target_type, target_id)
      .first<{ id: string }>();

    if (existing) {
      await db.prepare('DELETE FROM favorites WHERE id = ? AND user_id = ?').bind(existing.id, user.id).run();
      return { status: 200, data: { success: true, isFavorite: false, target_type, target_id } };
    }

    await db
      .prepare('INSERT OR IGNORE INTO favorites (id, user_id, target_type, target_id) VALUES (?, ?, ?, ?)')
      .bind('fav_' + crypto.randomUUID().slice(0, 10), user.id, target_type, target_id)
      .run();

    return { status: 200, data: { success: true, isFavorite: true, target_type, target_id } };
  }

  // ==================== COUPONS ====================

  // POST /api/coupons/validate
  if (method === 'POST' && path === '/api/coupons/validate') {
    const rl = await checkEndpointRateLimit(db, 'validate_coupon', ip, 40, 60);
    if (!rl.allowed) return { status: 429, data: { error: 'Muitas tentativas de cupom. Aguarde um minuto.' } };

    const { code, items = [], delivery_type = 'delivery', neighborhood, customer_email } = body || {};
    if (!code || !Array.isArray(items) || items.length === 0) {
      return { status: 400, data: { error: 'Informe um cupom e adicione itens ao carrinho.' } };
    }

    const productIds = items.map((it: any) => String(it.product_id || '').trim()).filter(Boolean);
    if (productIds.length === 0) {
      return { status: 400, data: { error: 'Carrinho sem produtos válidos.' } };
    }

    const { results: dbProducts } = await db
      .prepare(`
        SELECT p.id, p.store_id, p.price, p.promotional_price, s.delivery_fee_base,
               s.free_delivery_minimum, s.neighborhood_fees_json
        FROM products p
        JOIN stores s ON s.id = p.store_id
        WHERE p.id IN (${productIds.map(() => '?').join(',')}) AND p.is_active = 1 AND s.status = 'active'
      `)
      .bind(...productIds)
      .all<any>();

    const pMap = new Map<string, any>();
    for (const p of dbProducts || []) pMap.set(p.id, p);

    const groupMap = new Map<string, { storeId: string; subtotal: number; deliveryFee: number; meta: any }>();
    for (const it of items) {
      const p = pMap.get(it.product_id);
      if (!p) continue;
      const qty = Math.max(1, parseInt(it.quantity) || 1);
      const unit = p.promotional_price && p.promotional_price > 0 ? Number(p.promotional_price) : Number(p.price);
      if (!groupMap.has(p.store_id)) {
        groupMap.set(p.store_id, { storeId: p.store_id, subtotal: 0, deliveryFee: 0, meta: p });
      }
      groupMap.get(p.store_id)!.subtotal += unit * qty;
    }

    const storeGroups: Array<{ storeId: string; subtotal: number; deliveryFee: number }> = [];
    for (const g of groupMap.values()) {
      let fee = 0;
      if (delivery_type === 'delivery') {
        if (g.meta.free_delivery_minimum && g.subtotal >= g.meta.free_delivery_minimum) {
          fee = 0;
        } else {
          let customFee: number | null = null;
          if (neighborhood && g.meta.neighborhood_fees_json) {
            try {
              const obj = typeof g.meta.neighborhood_fees_json === 'string' ? JSON.parse(g.meta.neighborhood_fees_json) : g.meta.neighborhood_fees_json;
              if (obj && obj[neighborhood] !== undefined) {
                const v = parseFloat(obj[neighborhood]);
                if (!Number.isNaN(v) && v >= 0) customFee = v;
              }
            } catch {}
          }
          fee = customFee !== null ? customFee : Number(g.meta.delivery_fee_base) || 7.0;
        }
      }
      storeGroups.push({ storeId: g.storeId, subtotal: Number(g.subtotal.toFixed(2)), deliveryFee: fee });
    }

    const evaluation = await evaluateCouponForCart(db, {
      rawCode: String(code),
      storeGroups,
      userId: user?.id || null,
      customerEmail: customer_email || user?.email || null
    });

    if (!evaluation.valid) {
      return { status: 400, data: { valid: false, error: evaluation.error } };
    }

    return { status: 200, data: evaluation };
  }

  // Merchant Coupons CRUD (2FA required, scoped to own store)
  if (path === '/api/merchant/coupons' || path.startsWith('/api/merchant/coupons/')) {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id, name FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 400, data: { error: 'Você precisa ter uma loja cadastrada.' } };

    if (method === 'GET' && path === '/api/merchant/coupons') {
      const { results } = await db
        .prepare('SELECT * FROM coupons WHERE store_id = ? ORDER BY created_at DESC')
        .bind(store.id)
        .all();
      return { status: 200, data: { coupons: results || [] } };
    }

    if (method === 'POST' && path === '/api/merchant/coupons') {
      return await createCouponHandler(db, body, store.id, user!.id);
    }

    const idMatch = path.match(/^\/api\/merchant\/coupons\/([a-zA-Z0-9_-]+)$/);
    if (idMatch) {
      const couponId = idMatch[1];
      const existing = await db.prepare('SELECT * FROM coupons WHERE id = ? AND store_id = ?').bind(couponId, store.id).first<any>();
      if (!existing) return { status: 404, data: { error: 'Cupom não encontrado nesta loja.' } };

      if (method === 'PATCH') {
        const isActive = body?.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;
        await db.prepare('UPDATE coupons SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND store_id = ?').bind(isActive, couponId, store.id).run();
        return { status: 200, data: { success: true } };
      }

      if (method === 'DELETE') {
        await db.prepare('DELETE FROM coupons WHERE id = ? AND store_id = ?').bind(couponId, store.id).run();
        return { status: 200, data: { success: true } };
      }
    }
  }

  // Admin Coupons CRUD (2FA required)
  if (path === '/api/admin/coupons' || path.startsWith('/api/admin/coupons/')) {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) return check.response;

    if (method === 'GET' && path === '/api/admin/coupons') {
      const { results } = await db
        .prepare(`
          SELECT c.*, s.name as store_name
          FROM coupons c
          LEFT JOIN stores s ON s.id = c.store_id
          ORDER BY c.created_at DESC
        `)
        .all();
      return { status: 200, data: { coupons: results || [] } };
    }

    if (method === 'POST' && path === '/api/admin/coupons') {
      const targetStoreId = body?.store_id ? String(body.store_id).trim() : null;
      return await createCouponHandler(db, body, targetStoreId, user!.id);
    }

    const idMatch = path.match(/^\/api\/admin\/coupons\/([a-zA-Z0-9_-]+)$/);
    if (idMatch) {
      const couponId = idMatch[1];
      if (method === 'PATCH') {
        const existing = await db.prepare('SELECT id, is_active FROM coupons WHERE id = ?').bind(couponId).first<any>();
        if (!existing) return { status: 404, data: { error: 'Cupom não encontrado.' } };
        const isActive = body?.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;
        await db.prepare('UPDATE coupons SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(isActive, couponId).run();
        return { status: 200, data: { success: true } };
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM coupons WHERE id = ?').bind(couponId).run();
        return { status: 200, data: { success: true } };
      }
    }
  }

  return null;
}

async function createCouponHandler(db: DatabaseAdapter, body: any, storeId: string | null, createdBy: string) {
  const code = normalizeCouponCode(body?.code);
  if (code.length < 3) {
    return { status: 400, data: { error: 'O código do cupom deve ter pelo menos 3 letras ou números.' } };
  }

  const discountType = ['percent', 'fixed', 'free_shipping'].includes(body?.discount_type) ? body.discount_type : 'percent';
  const discountValue = discountType === 'free_shipping' ? 0 : Number(body?.discount_value || 0);
  if (discountType === 'percent' && (Number.isNaN(discountValue) || discountValue <= 0 || discountValue > 90)) {
    return { status: 400, data: { error: 'Desconto percentual deve ficar entre 1% e 90%.' } };
  }
  if (discountType === 'fixed' && (Number.isNaN(discountValue) || discountValue <= 0)) {
    return { status: 400, data: { error: 'Valor de desconto fixo deve ser maior que zero.' } };
  }

  const minOrderAmount = Math.max(0, Number(body?.min_order_amount) || 0);
  const maxDiscountAmount =
    body?.max_discount_amount !== undefined && body?.max_discount_amount !== '' && body?.max_discount_amount !== null
      ? Math.max(0, Number(body.max_discount_amount))
      : null;
  const usageLimit =
    body?.usage_limit !== undefined && body?.usage_limit !== '' && body?.usage_limit !== null
      ? Math.max(1, parseInt(body.usage_limit))
      : null;
  const firstPurchaseOnly = body?.first_purchase_only ? 1 : 0;
  const expiresAt = body?.expires_at ? String(body.expires_at).trim() : null;
  const description = String(body?.description || '').trim().slice(0, 180);

  const dup = await db.prepare('SELECT id FROM coupons WHERE UPPER(code) = ?').bind(code).first();
  if (dup) {
    return { status: 409, data: { error: 'Já existe um cupom com este código.' } };
  }

  const id = 'cpn_' + crypto.randomUUID().slice(0, 10);
  await db
    .prepare(`
      INSERT INTO coupons (
        id, code, description, discount_type, discount_value, min_order_amount,
        max_discount_amount, store_id, usage_limit, used_count, first_purchase_only,
        expires_at, is_active, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1, ?)
    `)
    .bind(
      id,
      code,
      description || null,
      discountType,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      storeId,
      usageLimit,
      firstPurchaseOnly,
      expiresAt,
      createdBy
    )
    .run();

  const created = await db.prepare('SELECT * FROM coupons WHERE id = ?').bind(id).first();
  return { status: 201, data: { success: true, coupon: created } };
}
