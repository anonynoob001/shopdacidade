// Shop da Cidade - Stores & Merchant Routes (Allowlisted Public Directory + 2FA-Enforced Merchant API)
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { createNotification, sendOrderEmailIfConfigured } from '../services/notify';
import { checkEndpointRateLimit, extractClientIp } from '../utils/httpSecurity';
import {
  formatPhoneBR,
  isValidCpfOrCnpj,
  isValidPhoneBR,
  normalizeDigits,
  slugifyText,
  validateSafeExternalImageUrl
} from '../utils/security';

export async function handleStoresRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, query, body, user, headers } = req;
  const ip = req.clientIp || extractClientIp(headers || {});

  // GET /api/stores (Public store directory — strict field allowlist & pagination)
  if (method === 'GET' && path === '/api/stores') {
    const rl = await checkEndpointRateLimit(db, 'pub_stores', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições. Aguarde alguns segundos.' } };
    }

    const category = query?.category;
    const search = query?.search;
    const neighborhood = query?.neighborhood;
    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(48, Math.max(1, Number(query?.limit) || 24));
    const offset = (page - 1) * limit;

    let whereSql = ` WHERE s.status = 'active'`;
    const params: any[] = [];

    if (category) {
      whereSql += ` AND (
        s.category = ?
        OR LOWER(s.category) = LOWER(?)
        OR s.category IN (SELECT name FROM product_categories WHERE slug = ? OR id = ?)
      )`;
      params.push(category, category, category, category);
    }
    if (neighborhood) {
      whereSql += ' AND s.neighborhood = ?';
      params.push(neighborhood);
    }
    if (search) {
      whereSql += ' AND (s.name LIKE ? OR s.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    const countRow = await db.prepare(`SELECT COUNT(*) as total FROM stores s ${whereSql}`).bind(...params).first<{ total: number }>();

    const sql = `
      SELECT s.id, s.name, s.slug, s.logo_url, s.banner_url, s.description, s.category,
             s.neighborhood, s.city, s.state, s.opening_hours_json, s.is_open,
             s.accepts_pickup, s.accepts_delivery, s.delivery_fee_base, s.delivery_time_min,
             s.free_delivery_minimum, s.is_featured, s.theme_color_primary, s.theme_color_secondary,
             s.custom_announcement,
             CASE WHEN COALESCE(s.whatsapp, s.phone) IS NOT NULL AND TRIM(COALESCE(s.whatsapp, s.phone)) != '' THEN 1 ELSE 0 END as has_contact,
             (SELECT COUNT(*) FROM products p WHERE p.store_id = s.id AND p.is_active = 1) as total_products,
             (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.target_type = 'store' AND r.target_id = s.id AND r.is_published = 1) as rating
      FROM stores s
      ${whereSql}
      ORDER BY s.is_featured DESC, s.name ASC
      LIMIT ? OFFSET ?
    `;

    const { results } = await db.prepare(sql).bind(...params, limit, offset).all();
    const total = Number(countRow?.total || 0);

    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=60' },
      data: {
        stores: results,
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    };
  }

  // GET /api/stores/:slug (Public store profile — strips private fields; gates contact phone unless logged in)
  const storeSlugMatch = path.match(/^\/api\/stores\/([a-zA-Z0-9_-]+)$/);
  if (method === 'GET' && storeSlugMatch) {
    const rl = await checkEndpointRateLimit(db, 'pub_store_detail', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições.' } };
    }

    const slug = storeSlugMatch[1];
    const storeRow = await db
      .prepare(`
        SELECT s.id, s.name, s.slug, s.logo_url, s.banner_url, s.description, s.category,
               s.phone, s.whatsapp, s.instagram, s.neighborhood, s.city, s.state,
               s.opening_hours_json, s.is_open, s.accepts_pickup, s.accepts_delivery,
               s.delivery_fee_base, s.delivery_time_min, s.free_delivery_minimum,
               s.is_featured, s.theme_color_primary, s.theme_color_secondary,
               s.custom_announcement, s.neighborhood_fees_json
        FROM stores s
        WHERE s.slug = ? AND s.status = 'active'
      `)
      .bind(slug)
      .first<any>();

    if (!storeRow) {
      return { status: 404, data: { error: 'Loja não encontrada.' } };
    }

    const hasContact = Boolean(storeRow.phone || storeRow.whatsapp);
    if (user) {
      storeRow.phone = storeRow.phone ? formatPhoneBR(storeRow.phone) : undefined;
      storeRow.whatsapp = storeRow.whatsapp ? formatPhoneBR(storeRow.whatsapp) : undefined;
    } else {
      delete storeRow.phone;
      delete storeRow.whatsapp;
    }
    storeRow.has_contact = hasContact;
    storeRow.contact_requires_login = !user && hasContact;

    const [productsRes, reviewsRes] = await Promise.all([
      db
        .prepare(`
          SELECT p.id, p.store_id, p.category_id, p.name, p.slug, p.description,
                 p.image_url, p.sku, p.price, p.promotional_price, p.stock_quantity,
                 p.variations_json, p.is_featured, p.weight_kg, c.name as category_name
          FROM products p
          LEFT JOIN product_categories c ON c.id = p.category_id
          WHERE p.store_id = ? AND p.is_active = 1
          ORDER BY p.is_featured DESC, p.name ASC
        `)
        .bind(storeRow.id)
        .all(),
      db
        .prepare(`
          SELECT r.id, r.rating, r.comment, r.is_verified, r.created_at, u.name as user_name
          FROM reviews r
          LEFT JOIN users u ON u.id = r.user_id
          WHERE r.target_type = 'store' AND r.target_id = ? AND r.is_published = 1
          ORDER BY r.created_at DESC
          LIMIT 10
        `)
        .bind(storeRow.id)
        .all()
    ]);

    return {
      status: 200,
      headers: { 'Cache-Control': user ? 'private, max-age=30' : 'public, max-age=60' },
      data: {
        store: storeRow,
        products: productsRes.results,
        reviews: reviewsRes.results
      }
    };
  }

  // ==================== MERCHANT PANEL ROUTES ====================

  // GET /api/merchant/store
  if (method === 'GET' && path === '/api/merchant/store') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT * FROM stores WHERE user_id = ?').bind(user!.id).first();
    return { status: 200, data: { store: store || null } };
  }

  // POST /api/merchant/store (Authenticated user registers store; validates CPF/CNPJ, phone, terms & image URLs)
  if (method === 'POST' && path === '/api/merchant/store') {
    if (!user) {
      return { status: 401, data: { error: 'Autenticação necessária.' } };
    }
    if (!['cliente', 'lojista', 'admin', 'superadmin'].includes(user.role)) {
      return { status: 403, data: { error: 'Perfil atual não autorizado a cadastrar loja.' } };
    }

    const existingStore = await db.prepare('SELECT id FROM stores WHERE user_id = ?').bind(user.id).first();
    if (existingStore) {
      return { status: 400, data: { error: 'Você já possui uma loja cadastrada.' } };
    }

    const {
      name,
      category,
      phone,
      whatsapp,
      cpf_cnpj,
      terms_accepted,
      street,
      number,
      neighborhood,
      description,
      delivery_fee_base,
      free_delivery_minimum,
      asaas_wallet_id,
      logo_url,
      banner_url
    } = body || {};

    if (!name || !category || !neighborhood) {
      return { status: 400, data: { error: 'Nome da loja, categoria e bairro são obrigatórios.' } };
    }

    const effectiveCpfCnpj = cpf_cnpj || user.cpf_cnpj;
    if (!isValidCpfOrCnpj(effectiveCpfCnpj)) {
      return { status: 400, data: { error: 'Informe um CPF ou CNPJ válido para cadastrar a loja.' } };
    }

    const effectivePhone = phone || whatsapp || user.phone;
    if (!isValidPhoneBR(effectivePhone)) {
      return { status: 400, data: { error: 'Informe um telefone/WhatsApp válido com DDD (ex: (94) 99999-9999).' } };
    }

    if (!user.terms_accepted_at && !terms_accepted) {
      return { status: 400, data: { error: 'Você precisa aceitar os Termos de Uso e Política de Privacidade.' } };
    }

    let safeLogoUrl = '/shop-da-cidade-logo-transparente.png';
    if (logo_url) {
      const checkLogo = validateSafeExternalImageUrl(logo_url);
      if (!checkLogo.valid) return { status: 400, data: { error: checkLogo.error || 'Logo inválido.' } };
      safeLogoUrl = checkLogo.url!;
    }

    let safeBannerUrl = 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=1200&h=400&fit=crop&q=80';
    if (banner_url) {
      const checkBanner = validateSafeExternalImageUrl(banner_url);
      if (!checkBanner.valid) return { status: 400, data: { error: checkBanner.error || 'Banner inválido.' } };
      safeBannerUrl = checkBanner.url!;
    }

    const baseSlug = slugifyText(String(name), 'loja');
    let slug = baseSlug;
    const slugTaken = await db.prepare('SELECT id FROM stores WHERE slug = ?').bind(slug).first();
    if (slugTaken) {
      slug = `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`;
    }

    const storeId = 'store_' + crypto.randomUUID().slice(0, 10);
    const formattedPhone = formatPhoneBR(effectivePhone);
    const formattedWa = whatsapp ? formatPhoneBR(whatsapp) : formattedPhone;

    await db
      .prepare(`
        INSERT INTO stores (
          id, user_id, name, slug, logo_url, banner_url, description, category,
          phone, whatsapp, street, number, neighborhood, city, state, zip_code,
          is_open, accepts_pickup, accepts_delivery, delivery_fee_base, delivery_time_min,
          free_delivery_minimum, asaas_wallet_id, plan_id, status, is_featured
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Canaã dos Carajás', 'PA', '68537-000', 1, 1, 1, ?, '30-50 min', ?, ?, 'plan_store_free', 'active', 0)
      `)
      .bind(
        storeId,
        user.id,
        String(name).trim(),
        slug,
        safeLogoUrl,
        safeBannerUrl,
        description || 'Loja oficial em Canaã dos Carajás',
        category,
        formattedPhone,
        formattedWa,
        street || null,
        number || null,
        neighborhood,
        Math.max(0, Number(delivery_fee_base) || 7.0),
        Math.max(0, Number(free_delivery_minimum) || 150.0),
        asaas_wallet_id ? String(asaas_wallet_id).trim() : null
      )
      .run();

    const legalVerRow = await db.prepare("SELECT value FROM platform_settings WHERE key = 'legal_docs_version'").first<{ value: string }>().catch(() => null);
    const docsVersion = legalVerRow?.value || '2.0';

    await db
      .prepare(`
        UPDATE users SET
          role = CASE WHEN role = 'cliente' THEN 'lojista' ELSE role END,
          cpf_cnpj = COALESCE(cpf_cnpj, ?),
          phone = COALESCE(phone, ?),
          terms_accepted_at = COALESCE(terms_accepted_at, CURRENT_TIMESTAMP),
          terms_version = COALESCE(terms_version, ?),
          privacy_version = COALESCE(privacy_version, ?),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(normalizeDigits(effectiveCpfCnpj), formattedPhone, docsVersion, docsVersion, user.id)
      .run();

    const created = await db.prepare('SELECT * FROM stores WHERE id = ?').bind(storeId).first();
    return {
      status: 201,
      data: {
        success: true,
        store: created,
        requires2FASetup: !user.two_factor_enabled
      }
    };
  }

  // PUT /api/merchant/store
  if (method === 'PUT' && path === '/api/merchant/store') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT * FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 404, data: { error: 'Loja não encontrada.' } };

    const {
      name,
      category,
      description,
      phone,
      whatsapp,
      street,
      number,
      neighborhood,
      is_open,
      accepts_pickup,
      accepts_delivery,
      delivery_fee_base,
      delivery_time_min,
      free_delivery_minimum,
      logo_url,
      banner_url,
      slug,
      custom_announcement,
      instagram,
      theme_color_primary,
      theme_color_secondary,
      opening_hours_json,
      neighborhood_fees_json,
      asaas_wallet_id
    } = body || {};

    if (phone && !isValidPhoneBR(phone)) {
      return { status: 400, data: { error: 'Telefone da loja inválido. Use DDD + número.' } };
    }
    if (whatsapp && !isValidPhoneBR(whatsapp)) {
      return { status: 400, data: { error: 'WhatsApp da loja inválido. Use DDD + número.' } };
    }
    if (logo_url) {
      const checkLogo = validateSafeExternalImageUrl(logo_url);
      if (!checkLogo.valid) return { status: 400, data: { error: checkLogo.error } };
    }
    if (banner_url) {
      const checkBanner = validateSafeExternalImageUrl(banner_url);
      if (!checkBanner.valid) return { status: 400, data: { error: checkBanner.error } };
    }

    let cleanSlug = slug ? slugifyText(String(slug), 'loja') : undefined;
    if (cleanSlug) {
      const slugExists = await db.prepare('SELECT id FROM stores WHERE slug = ? AND id != ?').bind(cleanSlug, store.id).first();
      if (slugExists) {
        cleanSlug = `${cleanSlug}-${Math.floor(Math.random() * 899 + 100)}`;
      }
    }

    await db
      .prepare(`
        UPDATE stores SET
          name = COALESCE(?, name),
          category = COALESCE(?, category),
          slug = COALESCE(?, slug),
          description = COALESCE(?, description),
          phone = COALESCE(?, phone),
          whatsapp = COALESCE(?, whatsapp),
          instagram = COALESCE(?, instagram),
          street = COALESCE(?, street),
          number = COALESCE(?, number),
          neighborhood = COALESCE(?, neighborhood),
          is_open = COALESCE(?, is_open),
          accepts_pickup = COALESCE(?, accepts_pickup),
          accepts_delivery = COALESCE(?, accepts_delivery),
          delivery_fee_base = COALESCE(?, delivery_fee_base),
          delivery_time_min = COALESCE(?, delivery_time_min),
          free_delivery_minimum = COALESCE(?, free_delivery_minimum),
          logo_url = COALESCE(?, logo_url),
          banner_url = COALESCE(?, banner_url),
          custom_announcement = COALESCE(?, custom_announcement),
          theme_color_primary = COALESCE(?, theme_color_primary),
          theme_color_secondary = COALESCE(?, theme_color_secondary),
          opening_hours_json = COALESCE(?, opening_hours_json),
          neighborhood_fees_json = COALESCE(?, neighborhood_fees_json),
          asaas_wallet_id = COALESCE(?, asaas_wallet_id),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(
        name || null,
        category || null,
        cleanSlug || null,
        description ?? null,
        phone ? formatPhoneBR(phone) : null,
        whatsapp ? formatPhoneBR(whatsapp) : null,
        instagram || null,
        street ?? null,
        number ?? null,
        neighborhood ?? null,
        is_open !== undefined ? (is_open ? 1 : 0) : null,
        accepts_pickup !== undefined ? (accepts_pickup ? 1 : 0) : null,
        accepts_delivery !== undefined ? (accepts_delivery ? 1 : 0) : null,
        delivery_fee_base !== undefined ? Math.max(0, Number(delivery_fee_base)) : null,
        delivery_time_min ?? null,
        free_delivery_minimum !== undefined ? Math.max(0, Number(free_delivery_minimum)) : null,
        logo_url || null,
        banner_url || null,
        custom_announcement !== undefined ? custom_announcement || null : null,
        theme_color_primary || null,
        theme_color_secondary || null,
        opening_hours_json !== undefined
          ? typeof opening_hours_json === 'string'
            ? opening_hours_json
            : JSON.stringify(opening_hours_json)
          : null,
        neighborhood_fees_json !== undefined
          ? typeof neighborhood_fees_json === 'string'
            ? neighborhood_fees_json
            : JSON.stringify(neighborhood_fees_json)
          : null,
        asaas_wallet_id !== undefined ? String(asaas_wallet_id).trim() || null : null,
        store.id
      )
      .run();

    const updated = await db.prepare('SELECT * FROM stores WHERE id = ?').bind(store.id).first();
    return { status: 200, data: { success: true, store: updated } };
  }

  // GET /api/merchant/products
  if (method === 'GET' && path === '/api/merchant/products') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 200, data: { products: [] } };

    const { results } = await db
      .prepare(`
        SELECT p.*, c.name as category_name
        FROM products p
        LEFT JOIN product_categories c ON c.id = p.category_id
        WHERE p.store_id = ?
        ORDER BY p.created_at DESC
      `)
      .bind(store.id)
      .all();

    return { status: 200, data: { products: results } };
  }

  // POST /api/merchant/products
  if (method === 'POST' && path === '/api/merchant/products') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT * FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 400, data: { error: 'Você ainda não possui uma loja cadastrada.' } };

    const planRow = await db
      .prepare('SELECT id, name, product_limit FROM subscription_plans WHERE id = ?')
      .bind(store.plan_id || 'plan_store_free')
      .first<any>();
    const maxProducts = Number(planRow?.product_limit) || 25;
    const countRow = await db
      .prepare('SELECT COUNT(*) as total FROM products WHERE store_id = ? AND is_active = 1')
      .bind(store.id)
      .first<{ total: number }>();

    if ((countRow?.total || 0) >= maxProducts) {
      return {
        status: 403,
        data: {
          error: `Limite de ${maxProducts} produtos ativos atingido no plano "${planRow?.name || 'Lojista Inicial'}". Faça upgrade na aba "Plano & Assinatura" para cadastrar mais produtos.`
        }
      };
    }

    const { name, category_id, description, price, promotional_price, stock_quantity, image_url, sku, weight_kg } = body || {};
    const numPrice = Number(price);
    const numPromo = promotional_price ? Number(promotional_price) : null;
    const numStock = Math.max(0, Number(stock_quantity) || 0);

    if (!name || !category_id || Number.isNaN(numPrice) || numPrice <= 0) {
      return { status: 400, data: { error: 'Nome, categoria e preço positivo são obrigatórios.' } };
    }
    if (numPromo !== null && (Number.isNaN(numPromo) || numPromo <= 0 || numPromo >= numPrice)) {
      return { status: 400, data: { error: 'Preço promocional deve ser positivo e menor que o preço original.' } };
    }

    let safeImageUrl = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&h=600&fit=crop&q=80';
    if (image_url) {
      const checkImg = validateSafeExternalImageUrl(image_url);
      if (!checkImg.valid) return { status: 400, data: { error: checkImg.error } };
      safeImageUrl = checkImg.url!;
    }

    const prodId = 'prod_' + crypto.randomUUID().slice(0, 10);
    const slug = `${slugifyText(String(name), 'produto')}-${Math.floor(100 + Math.random() * 900)}`;

    await db
      .prepare(`
        INSERT INTO products (
          id, store_id, category_id, name, slug, description, image_url, sku,
          price, promotional_price, stock_quantity, is_active, weight_kg
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      .bind(
        prodId,
        store.id,
        category_id,
        String(name).trim(),
        slug,
        description || '',
        safeImageUrl,
        sku || 'CAR-' + Math.floor(1000 + Math.random() * 9000),
        numPrice,
        numPromo,
        numStock,
        Math.max(0.05, Number(weight_kg) || 0.5)
      )
      .run();

    const created = await db.prepare('SELECT * FROM products WHERE id = ?').bind(prodId).first();
    return { status: 201, data: { success: true, product: created } };
  }

  // PUT /api/merchant/products/:id
  const prodMatch = path.match(/^\/api\/merchant\/products\/([a-zA-Z0-9_-]+)$/);
  if (method === 'PUT' && prodMatch) {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id, plan_id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 403, data: { error: 'Acesso negado.' } };

    const prodId = prodMatch[1];
    const existingProd = await db.prepare('SELECT id, is_active, price FROM products WHERE id = ? AND store_id = ?').bind(prodId, store.id).first<any>();
    if (!existingProd) return { status: 404, data: { error: 'Produto não encontrado.' } };

    const { name, category_id, description, price, promotional_price, stock_quantity, image_url, sku, is_active } = body || {};

    if (price !== undefined && (Number.isNaN(Number(price)) || Number(price) <= 0)) {
      return { status: 400, data: { error: 'O preço do produto deve ser maior que zero.' } };
    }
    if (stock_quantity !== undefined && (Number.isNaN(Number(stock_quantity)) || Number(stock_quantity) < 0)) {
      return { status: 400, data: { error: 'Estoque não pode ser negativo.' } };
    }
    if (image_url) {
      const checkImg = validateSafeExternalImageUrl(image_url);
      if (!checkImg.valid) return { status: 400, data: { error: checkImg.error } };
    }

    if ((is_active === true || is_active === 1) && !existingProd.is_active) {
      const planRow = await db
        .prepare('SELECT id, name, product_limit FROM subscription_plans WHERE id = ?')
        .bind(store.plan_id || 'plan_store_free')
        .first<any>();
      const maxProducts = Number(planRow?.product_limit) || 25;
      const countRow = await db
        .prepare('SELECT COUNT(*) as total FROM products WHERE store_id = ? AND is_active = 1')
        .bind(store.id)
        .first<{ total: number }>();
      if ((countRow?.total || 0) >= maxProducts) {
        return {
          status: 403,
          data: {
            error: `Limite de ${maxProducts} produtos ativos atingido no plano "${planRow?.name || 'Lojista Inicial'}". Faça upgrade para reativar este produto.`
          }
        };
      }
    }

    await db
      .prepare(`
        UPDATE products SET
          name = COALESCE(?, name),
          category_id = COALESCE(?, category_id),
          description = COALESCE(?, description),
          price = COALESCE(?, price),
          promotional_price = ?,
          stock_quantity = COALESCE(?, stock_quantity),
          image_url = COALESCE(?, image_url),
          sku = COALESCE(?, sku),
          is_active = COALESCE(?, is_active),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND store_id = ?
      `)
      .bind(
        name || null,
        category_id || null,
        description ?? null,
        price !== undefined ? Number(price) : null,
        promotional_price ? Number(promotional_price) : null,
        stock_quantity !== undefined ? Number(stock_quantity) : null,
        image_url || null,
        sku || null,
        is_active !== undefined ? (is_active ? 1 : 0) : null,
        prodId,
        store.id
      )
      .run();

    const updated = await db.prepare('SELECT * FROM products WHERE id = ?').bind(prodId).first();
    return { status: 200, data: { success: true, product: updated } };
  }

  // DELETE /api/merchant/products/:id
  if (method === 'DELETE' && prodMatch) {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 403, data: { error: 'Acesso negado.' } };

    const prodId = prodMatch[1];
    const existing = await db.prepare('SELECT id FROM products WHERE id = ? AND store_id = ?').bind(prodId, store.id).first();
    if (!existing) return { status: 404, data: { error: 'Produto não encontrado nesta loja.' } };

    await db.prepare('UPDATE products SET is_active = 0 WHERE id = ? AND store_id = ?').bind(prodId, store.id).run();
    return { status: 200, data: { success: true, message: 'Produto desativado com sucesso.' } };
  }

  // POST /api/merchant/products/:id/duplicate
  const dupProdMatch = path.match(/^\/api\/merchant\/products\/([a-zA-Z0-9_-]+)\/duplicate$/);
  if (method === 'POST' && dupProdMatch) {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id, plan_id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 403, data: { error: 'Acesso negado.' } };

    const planRow = await db
      .prepare('SELECT name, product_limit FROM subscription_plans WHERE id = ?')
      .bind(store.plan_id || 'plan_store_free')
      .first<any>();
    const maxProducts = Number(planRow?.product_limit) || 25;
    const countRow = await db
      .prepare('SELECT COUNT(*) as total FROM products WHERE store_id = ? AND is_active = 1')
      .bind(store.id)
      .first<{ total: number }>();

    if ((countRow?.total || 0) >= maxProducts) {
      return {
        status: 403,
        data: { error: `Limite de ${maxProducts} produtos ativos atingido no seu plano.` }
      };
    }

    const orig = await db
      .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
      .bind(dupProdMatch[1], store.id)
      .first<any>();
    if (!orig) return { status: 404, data: { error: 'Produto não encontrado.' } };

    const newId = 'prod_' + crypto.randomUUID().slice(0, 10);
    const copyName = `${orig.name} (Cópia)`.slice(0, 120);
    const copySlug = `${slugifyText(copyName, 'produto')}-${Math.floor(100 + Math.random() * 900)}`;

    await db
      .prepare(`
        INSERT INTO products (
          id, store_id, category_id, name, slug, description, image_url,
          sku, price, promotional_price, stock_quantity, is_active, weight_kg
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      .bind(
        newId,
        store.id,
        orig.category_id,
        copyName,
        copySlug,
        orig.description || '',
        orig.image_url,
        orig.sku ? `${orig.sku}-C` : 'CAR-' + Math.floor(1000 + Math.random() * 9000),
        orig.price,
        orig.promotional_price || null,
        orig.stock_quantity,
        orig.weight_kg || 0.5
      )
      .run();

    const created = await db.prepare('SELECT * FROM products WHERE id = ?').bind(newId).first();
    return { status: 201, data: { success: true, product: created } };
  }

  // POST /api/merchant/products/bulk-import
  if (method === 'POST' && path === '/api/merchant/products/bulk-import') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id, plan_id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 400, data: { error: 'Você ainda não possui uma loja cadastrada.' } };

    const rows = Array.isArray(body?.products) ? body.products : [];
    if (rows.length === 0) {
      return { status: 400, data: { error: 'Envie ao menos uma linha de produto para importar.' } };
    }
    if (rows.length > 100) {
      return { status: 400, data: { error: 'Limite de 100 produtos por importação.' } };
    }

    const [planRow, countRow, catsRes] = await Promise.all([
      db.prepare('SELECT name, product_limit FROM subscription_plans WHERE id = ?').bind(store.plan_id || 'plan_store_free').first<any>(),
      db.prepare('SELECT COUNT(*) as total FROM products WHERE store_id = ? AND is_active = 1').bind(store.id).first<{ total: number }>(),
      db.prepare('SELECT id, name, slug FROM product_categories WHERE is_active = 1').all<{ id: string; name: string; slug: string }>()
    ]);

    const maxProducts = Number(planRow?.product_limit) || 25;
    let currentCount = Number(countRow?.total || 0);
    const categories = catsRes.results || [];
    const fallbackCatId = categories[0]?.id || 'cat_construcao';

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      if (currentCount >= maxProducts) {
        errors.push(`Linha ${i + 1}: limite de ${maxProducts} produtos ativos atingido.`);
        skipped++;
        continue;
      }
      const raw = rows[i] || {};
      const pName = String(raw.name || '').trim().slice(0, 120);
      const pPrice = Number(String(raw.price ?? '').replace(',', '.'));
      const rawPromo = raw.promotional_price !== undefined && raw.promotional_price !== '' ? Number(String(raw.promotional_price).replace(',', '.')) : null;
      const pStock = Math.max(0, parseInt(raw.stock_quantity) || 0);

      if (!pName || Number.isNaN(pPrice) || pPrice <= 0) {
        errors.push(`Linha ${i + 1}: nome ou preço inválido.`);
        skipped++;
        continue;
      }
      if (rawPromo !== null && (Number.isNaN(rawPromo) || rawPromo <= 0 || rawPromo >= pPrice)) {
        errors.push(`Linha ${i + 1}: preço promocional inválido.`);
        skipped++;
        continue;
      }

      const catNeedle = String(raw.category || raw.category_id || '').trim().toLowerCase();
      const matchedCat = categories.find(
        c => c.id.toLowerCase() === catNeedle || c.slug.toLowerCase() === catNeedle || c.name.toLowerCase() === catNeedle
      );
      const catId = matchedCat?.id || fallbackCatId;

      let safeImg = '';
      if (raw.image_url) {
        const chk = validateSafeExternalImageUrl(String(raw.image_url));
        if (chk.valid && chk.url) safeImg = chk.url;
      }

      const prodId = 'prod_' + crypto.randomUUID().slice(0, 10);
      const slug = `${slugifyText(pName, 'produto')}-${Math.floor(100 + Math.random() * 900)}`;

      await db
        .prepare(`
          INSERT INTO products (
            id, store_id, category_id, name, slug, description, image_url, sku,
            price, promotional_price, stock_quantity, is_active, weight_kg
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0.5)
        `)
        .bind(
          prodId,
          store.id,
          catId,
          pName,
          slug,
          String(raw.description || '').trim().slice(0, 600),
          safeImg || null,
          String(raw.sku || '').trim().slice(0, 40) || 'CAR-' + Math.floor(1000 + Math.random() * 9000),
          Number(pPrice.toFixed(2)),
          rawPromo ? Number(rawPromo.toFixed(2)) : null,
          pStock
        )
        .run();

      imported++;
      currentCount++;
    }

    return {
      status: 200,
      data: { success: true, imported, skipped, errors: errors.slice(0, 15) }
    };
  }

  // GET /api/merchant/orders
  if (method === 'GET' && path === '/api/merchant/orders') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 200, data: { orders: [] } };

    const { results } = await db
      .prepare(`
        SELECT so.*, o.order_code, o.customer_name, o.customer_phone, o.payment_method, o.payment_status,
               o.shipping_address_json, o.delivery_type
        FROM sub_orders so
        JOIN orders o ON o.id = so.order_id
        WHERE so.store_id = ?
        ORDER BY so.created_at DESC
      `)
      .bind(store.id)
      .all();

    for (const subOrder of results as any[]) {
      const items = await db.prepare('SELECT * FROM order_items WHERE sub_order_id = ?').bind(subOrder.id).all();
      subOrder.items = items.results;
    }

    return { status: 200, data: { orders: results } };
  }

  // PATCH /api/merchant/orders/:id/status
  const orderStatusMatch = path.match(/^\/api\/merchant\/orders\/([a-zA-Z0-9_-]+)\/status$/);
  if (method === 'PATCH' && orderStatusMatch) {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) return { status: 403, data: { error: 'Acesso negado.' } };

    const subOrderId = orderStatusMatch[1];
    const { status } = body || {};
    const validStatuses = ['pending', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'cancelled'];

    if (!validStatuses.includes(status)) {
      return { status: 400, data: { error: 'Status de pedido inválido.' } };
    }

    const currentSub = await db
      .prepare(`
        SELECT so.id, so.status, so.sub_order_code, o.order_code, o.user_id as customer_user_id,
               o.customer_email, s.name as store_name
        FROM sub_orders so
        JOIN orders o ON o.id = so.order_id
        JOIN stores s ON s.id = so.store_id
        WHERE so.id = ? AND so.store_id = ?
      `)
      .bind(subOrderId, store.id)
      .first<any>();
    if (!currentSub) {
      return { status: 404, data: { error: 'Sub-pedido não encontrado para esta loja.' } };
    }

    await db
      .prepare('UPDATE sub_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND store_id = ?')
      .bind(status, subOrderId, store.id)
      .run();

    if (status === 'cancelled' && currentSub.status !== 'cancelled') {
      const { results: items } = await db
        .prepare('SELECT product_id, quantity FROM order_items WHERE sub_order_id = ?')
        .bind(subOrderId)
        .all<any>();
      for (const it of items || []) {
        await db.prepare('UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?').bind(it.quantity, it.product_id).run();
      }
    }

    const statusLabelMap: Record<string, string> = {
      pending: 'Aguardando confirmação',
      preparing: 'Em preparação',
      ready_for_pickup: 'Pronto para retirada',
      out_for_delivery: 'Saiu para entrega',
      delivered: 'Entregue',
      cancelled: 'Cancelado'
    };
    const friendlyStatus = statusLabelMap[status] || status;

    await createNotification(db, {
      userId: currentSub.customer_user_id,
      title: `Pedido ${currentSub.order_code}: ${friendlyStatus}`,
      message: `A loja ${currentSub.store_name} atualizou o status do seu pedido para "${friendlyStatus}".${status === 'delivered' ? ' Avalie a sua experiência!' : ''}`,
      linkUrl: `/pedido/${currentSub.order_code}`
    });

    if (currentSub.customer_email) {
      await sendOrderEmailIfConfigured({
        to: currentSub.customer_email,
        subject: `Pedido ${currentSub.order_code} - ${friendlyStatus}`,
        text: `Olá! A loja ${currentSub.store_name} atualizou o seu pedido ${currentSub.order_code} para: ${friendlyStatus}.`
      });
    }

    return { status: 200, data: { success: true, status } };
  }

  // GET /api/merchant/analytics
  if (method === 'GET' && path === '/api/merchant/analytics') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const store = await db.prepare('SELECT id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
    if (!store) {
      return {
        status: 200,
        data: {
          analytics: {
            totalOrders: 0,
            grossSales: 0,
            totalCommissions: 0,
            netEarnings: 0,
            total_orders: 0,
            gross_sales: 0,
            total_commissions: 0,
            net_earnings: 0
          }
        }
      };
    }

    const stats = await db
      .prepare(`
        SELECT 
          COUNT(*) as total_orders,
          COALESCE(SUM(store_subtotal), 0) as gross_sales,
          COALESCE(SUM(commission_amount), 0) as total_commissions,
          COALESCE(SUM(store_net_amount), 0) as net_earnings
        FROM sub_orders
        WHERE store_id = ? AND status != 'cancelled'
      `)
      .bind(store.id)
      .first<any>();

    return {
      status: 200,
      data: {
        analytics: {
          totalOrders: Number(stats?.total_orders || 0),
          grossSales: Number(stats?.gross_sales || 0),
          totalCommissions: Number(stats?.total_commissions || 0),
          netEarnings: Number(stats?.net_earnings || 0),
          total_orders: Number(stats?.total_orders || 0),
          gross_sales: Number(stats?.gross_sales || 0),
          total_commissions: Number(stats?.total_commissions || 0),
          net_earnings: Number(stats?.net_earnings || 0)
        }
      }
    };
  }

  return null;
}
