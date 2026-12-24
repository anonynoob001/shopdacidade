// Shop da Cidade - Products Public Catalog & Search Routes
import { DatabaseAdapter } from '../db';
import { ApiRequest } from '../router';
import { checkEndpointRateLimit, extractClientIp } from '../utils/httpSecurity';
import { formatPhoneBR } from '../utils/security';

export async function handleProductsRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, query, user, headers } = req;
  const ip = req.clientIp || extractClientIp(headers || {});

  // GET /api/products (Allowlisted public catalog with pagination)
  if (method === 'GET' && path === '/api/products') {
    const rl = await checkEndpointRateLimit(db, 'pub_products', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições. Aguarde alguns segundos.' } };
    }

    const category = query?.category;
    const store = query?.store;
    const search = query?.search;
    const minPrice = query?.minPrice;
    const maxPrice = query?.maxPrice;
    const sort = query?.sort || 'recent';
    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(48, Math.max(1, Number(query?.limit) || 20));
    const offset = (page - 1) * limit;

    let whereSql = ` WHERE p.is_active = 1 AND s.status = 'active'`;
    const params: any[] = [];

    if (category) {
      whereSql += ' AND (c.slug = ? OR p.category_id = ?)';
      params.push(category, category);
    }
    if (store) {
      whereSql += ' AND (s.slug = ? OR s.id = ?)';
      params.push(store, store);
    }
    if (search) {
      whereSql += ' AND (p.name LIKE ? OR p.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (minPrice) {
      whereSql += ' AND COALESCE(p.promotional_price, p.price) >= ?';
      params.push(Number(minPrice));
    }
    if (maxPrice) {
      whereSql += ' AND COALESCE(p.promotional_price, p.price) <= ?';
      params.push(Number(maxPrice));
    }

    const countRow = await db
      .prepare(`
        SELECT COUNT(*) as total
        FROM products p
        JOIN stores s ON s.id = p.store_id
        LEFT JOIN product_categories c ON c.id = p.category_id
        ${whereSql}
      `)
      .bind(...params)
      .first<{ total: number }>();

    let orderClause = ' ORDER BY p.is_featured DESC, p.created_at DESC';
    if (sort === 'price_asc') {
      orderClause = ' ORDER BY COALESCE(p.promotional_price, p.price) ASC';
    } else if (sort === 'price_desc') {
      orderClause = ' ORDER BY COALESCE(p.promotional_price, p.price) DESC';
    } else if (sort === 'name') {
      orderClause = ' ORDER BY p.name ASC';
    }

    const sql = `
      SELECT p.id, p.store_id, p.category_id, p.name, p.slug, p.description,
             p.image_url, p.sku, p.price, p.promotional_price, p.stock_quantity,
             p.variations_json, p.is_featured, p.weight_kg, p.created_at,
             s.name as store_name, s.slug as store_slug, s.neighborhood as store_neighborhood,
             s.delivery_fee_base, s.delivery_time_min, s.is_open as store_is_open,
             s.opening_hours_json as store_opening_hours_json, c.name as category_name,
             (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.target_type = 'product' AND r.target_id = p.id AND r.is_published = 1) as rating_average,
             (SELECT COUNT(*) FROM reviews r WHERE r.target_type = 'product' AND r.target_id = p.id AND r.is_published = 1) as total_reviews
      FROM products p
      JOIN stores s ON s.id = p.store_id
      LEFT JOIN product_categories c ON c.id = p.category_id
      ${whereSql}
      ${orderClause}
      LIMIT ? OFFSET ?
    `;

    const { results } = await db.prepare(sql).bind(...params, limit, offset).all();
    const total = Number(countRow?.total || 0);

    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=60' },
      data: {
        products: results,
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    };
  }

  // GET /api/products/:id (Allowlisted product details; WhatsApp gated to logged-in users)
  const prodMatch = path.match(/^\/api\/products\/([a-zA-Z0-9_-]+)$/);
  if (method === 'GET' && prodMatch) {
    const rl = await checkEndpointRateLimit(db, 'pub_product_detail', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições.' } };
    }

    const idOrSlug = prodMatch[1];
    const product = await db
      .prepare(`
        SELECT p.id, p.store_id, p.category_id, p.name, p.slug, p.description,
               p.image_url, p.additional_images_json, p.sku, p.price, p.promotional_price,
               p.stock_quantity, p.variations_json, p.is_featured, p.weight_kg, p.created_at,
               s.name as store_name, s.slug as store_slug, s.logo_url as store_logo_url,
               s.neighborhood as store_neighborhood, s.delivery_fee_base, s.delivery_time_min,
               s.whatsapp as store_whatsapp, s.free_delivery_minimum, s.accepts_delivery,
               s.accepts_pickup, s.is_open as store_is_open, s.opening_hours_json as store_opening_hours_json,
               c.name as category_name,
               (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.target_type = 'product' AND r.target_id = p.id AND r.is_published = 1) as rating_average,
               (SELECT COUNT(*) FROM reviews r WHERE r.target_type = 'product' AND r.target_id = p.id AND r.is_published = 1) as total_reviews,
               (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.target_type = 'store' AND r.target_id = s.id AND r.is_published = 1) as store_rating
        FROM products p
        JOIN stores s ON s.id = p.store_id
        LEFT JOIN product_categories c ON c.id = p.category_id
        WHERE (p.id = ? OR p.slug = ?) AND p.is_active = 1 AND s.status = 'active'
      `)
      .bind(idOrSlug, idOrSlug)
      .first<any>();

    if (!product) {
      return { status: 404, data: { error: 'Produto não encontrado ou indisponível.' } };
    }

    const hasContact = Boolean(product.store_whatsapp);
    if (user && product.store_whatsapp) {
      product.store_whatsapp = formatPhoneBR(product.store_whatsapp);
    } else {
      delete product.store_whatsapp;
    }
    product.has_contact = hasContact;
    product.contact_requires_login = !user && hasContact;

    const [related, reviewsRes] = await Promise.all([
      db
        .prepare(`
          SELECT p.id, p.store_id, p.name, p.slug, p.image_url, p.price, p.promotional_price,
                 p.stock_quantity, s.name as store_name, s.slug as store_slug
          FROM products p
          JOIN stores s ON s.id = p.store_id
          WHERE p.store_id = ? AND p.id != ? AND p.is_active = 1
          LIMIT 4
        `)
        .bind(product.store_id, product.id)
        .all(),
      db
        .prepare(`
          SELECT r.id, r.rating, r.comment, r.is_verified, r.created_at, u.name as user_name
          FROM reviews r
          LEFT JOIN users u ON u.id = r.user_id
          WHERE r.target_type = 'product' AND r.target_id = ? AND r.is_published = 1
          ORDER BY r.created_at DESC
          LIMIT 20
        `)
        .bind(product.id)
        .all()
    ]);

    return {
      status: 200,
      headers: { 'Cache-Control': user ? 'private, max-age=30' : 'public, max-age=60' },
      data: {
        product,
        related: related.results,
        reviews: (reviewsRes.results || []).map((r: any) => ({
          ...r,
          user_name: r.user_name ? String(r.user_name).split(' ').slice(0, 2).join(' ') : 'Cliente'
        }))
      }
    };
  }

  return null;
}
