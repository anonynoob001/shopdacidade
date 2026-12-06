// Shop da Cidade - Public Endpoints (Strict Field Allowlists, Contact Gating, Cache & Rate Limit)
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { runSchemaMigration } from '../schema_ddl';
import { checkEndpointRateLimit, extractClientIp } from '../utils/httpSecurity';
import { formatPhoneBR } from '../utils/security';

const PUBLIC_DISPLAY_SETTINGS_ALLOWLIST = new Set([
  'platform_name',
  'site_tagline',
  'site_logo_url',
  'city_name',
  'city_state',
  'primary_color',
  'primary_text_color',
  'secondary_color',
  'accent_color',
  'accent_text_color',
  'notice_bg_color',
  'notice_text_color',
  'topbar_bg_color',
  'header_text_color',
  'header_input_bg_color',
  'footer_bg_color',
  'footer_text_color',
  'page_bg_color',
  'card_bg_color',
  'card_border_color',
  'text_primary_color',
  'text_secondary_color',
  'hero_bg_color',
  'hero_bg_end_color',
  'hero_text_color',
  'dark_section_bg_color',
  'dark_card_bg_color',
  'bottom_nav_bg_color',
  'badge_open_color',
  'theme_color_primary',
  'theme_color_secondary',
  'official_whatsapp',
  'official_email',
  'banner_notice',
  'banner_notice_active',
  'demo_mode_enabled',
  'announcement_text',
  'maintenance_mode'
]);

const DEFAULT_DISPLAY_SETTINGS: Record<string, string> = {
  platform_name: 'Shop da Cidade',
  site_tagline: 'O Shopping Virtual da Sua Cidade',
  site_logo_url: '/shop-da-cidade-logo-transparente.png',
  city_name: 'Canaã dos Carajás',
  city_state: 'PA',
  primary_color: '#0047F7',
  primary_text_color: '#FFFFFF',
  secondary_color: '#071536',
  accent_color: '#FA4802',
  accent_text_color: '#FFFFFF',
  notice_bg_color: '#0047F7',
  notice_text_color: '#FFFFFF',
  topbar_bg_color: '#050E24',
  header_text_color: '#F8FAFC',
  header_input_bg_color: '#0F172A',
  footer_bg_color: '#071536',
  footer_text_color: '#94A3B8',
  page_bg_color: '#F8FAFC',
  card_bg_color: '#FFFFFF',
  card_border_color: '#E2E8F0',
  text_primary_color: '#0F172A',
  text_secondary_color: '#64748B',
  hero_bg_color: '#071536',
  hero_bg_end_color: '#0047F7',
  hero_text_color: '#FFFFFF',
  dark_section_bg_color: '#071536',
  dark_card_bg_color: '#0B1C44',
  bottom_nav_bg_color: '#FFFFFF',
  badge_open_color: '#059669',
  official_whatsapp: '',
  official_email: 'atendimento@shopdacidade.com.br',
  banner_notice: 'Bem-vindo ao Shop da Cidade em Canaã dos Carajás!',
  banner_notice_active: '1',
  demo_mode_enabled: '0'
};

function sanitizePublicSettingsMap(rows: Array<{ key: string; value: string }>): Record<string, string> {
  const out: Record<string, string> = { ...DEFAULT_DISPLAY_SETTINGS };
  for (const row of rows) {
    if (!PUBLIC_DISPLAY_SETTINGS_ALLOWLIST.has(row.key)) continue;
    if (row.key === 'site_logo_url') {
      const val = String(row.value || '').trim();
      // Never serve oversized base64 blobs on unauthenticated public endpoints
      if (!val || val.startsWith('data:') || val.length > 4096) {
        out.site_logo_url = '/shop-da-cidade-logo-transparente.png';
      } else {
        out.site_logo_url = val;
      }
      continue;
    }
    out[row.key] = row.value;
  }
  return out;
}

export async function handlePublicRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, query, user, headers } = req;
  const ip = req.clientIp || extractClientIp(headers || {});

  // GET /api/public/initial-data (Slim, allowlisted public payload for homepage)
  if (method === 'GET' && path === '/api/public/initial-data') {
    const rl = await checkEndpointRateLimit(db, 'pub_init', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições. Aguarde alguns segundos.' } };
    }

    try {
      const [banners, productCats, serviceCats, settingsRows, featuredStores, featuredProducts, featuredProviders, ads] = await Promise.all([
        db.prepare(`
          SELECT id, title, subtitle, image_url, link_url, target_type, position
          FROM promotional_banners
          WHERE is_active = 1
          ORDER BY position ASC
          LIMIT 8
        `).all().catch(() => ({ results: [] })),
        db.prepare(`
          SELECT pc.id, pc.name, pc.slug, pc.icon, pc.sort_order,
            (SELECT COUNT(*) FROM stores s WHERE s.status = 'active' AND (
              s.category = pc.name OR LOWER(s.category) = LOWER(pc.name) OR s.category = pc.slug
            )) as store_count,
            (SELECT COUNT(*) FROM products p JOIN stores s ON s.id = p.store_id WHERE p.category_id = pc.id AND p.is_active = 1 AND s.status = 'active') as product_count
          FROM product_categories pc
          WHERE pc.is_active = 1
          ORDER BY pc.sort_order ASC
        `).all().catch(() => ({ results: [] })),
        db.prepare(`
          SELECT sc.id, sc.name, sc.slug, sc.icon, sc.description, sc.sort_order,
            (SELECT COUNT(*) FROM service_providers sp WHERE sp.category_id = sc.id AND sp.is_approved = 1) as provider_count
          FROM service_categories sc
          WHERE sc.is_active = 1
          ORDER BY sc.sort_order ASC
        `).all().catch(() => ({ results: [] })),
        db.prepare('SELECT key, value FROM platform_settings').all().catch(() => ({ results: [] })),
        db.prepare(`
          SELECT s.id, s.name, s.slug, s.logo_url, s.banner_url, s.description, s.category,
                 s.neighborhood, s.city, s.state, s.is_open, s.accepts_pickup, s.accepts_delivery,
                 s.delivery_fee_base, s.delivery_time_min, s.free_delivery_minimum, s.is_featured,
                 s.custom_announcement, s.theme_color_primary, s.theme_color_secondary,
                 (SELECT COUNT(*) FROM products p WHERE p.store_id = s.id AND p.is_active = 1) as total_products,
                 (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.target_type = 'store' AND r.target_id = s.id AND r.is_published = 1) as rating
          FROM stores s
          WHERE s.status = 'active'
          ORDER BY s.is_featured DESC, s.name ASC
          LIMIT 24
        `).all().catch(() => ({ results: [] })),
        db.prepare(`
          SELECT p.id, p.store_id, p.category_id, p.name, p.slug, p.image_url,
                 p.price, p.promotional_price, p.stock_quantity, p.is_featured,
                 s.name as store_name, s.slug as store_slug, s.neighborhood as store_neighborhood,
                 c.name as category_name
          FROM products p
          JOIN stores s ON s.id = p.store_id
          LEFT JOIN product_categories c ON c.id = p.category_id
          WHERE p.is_active = 1 AND s.status = 'active'
          ORDER BY p.is_featured DESC, p.created_at DESC
          LIMIT 12
        `).all().catch(() => ({ results: [] })),
        db.prepare(`
          SELECT sp.id, sp.business_name, sp.slug, sp.photo_url, sp.category_id, sp.specialty,
                 sp.description, sp.neighborhoods_json, sp.starting_price, sp.availability_status,
                 sp.is_featured, sp.rating_average, sp.total_reviews,
                 sc.name as category_name, sc.slug as category_slug
          FROM service_providers sp
          JOIN service_categories sc ON sc.id = sp.category_id
          WHERE sp.is_approved = 1
          ORDER BY sp.is_featured DESC, sp.rating_average DESC
          LIMIT 6
        `).all().catch(() => ({ results: [] })),
        db.prepare(`
          SELECT id, advertiser_name, title, image_url, click_url
          FROM local_ads
          WHERE is_active = 1
          LIMIT 4
        `).all().catch(() => ({ results: [] }))
      ]);

      const settingsObj = sanitizePublicSettingsMap((settingsRows?.results || []) as any[]);

      return {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=60' },
        data: {
          banners: banners?.results || [],
          productCategories: productCats?.results || [],
          serviceCategories: serviceCats?.results || [],
          featuredStores: featuredStores?.results || [],
          featuredProducts: featuredProducts?.results || [],
          featuredProviders: featuredProviders?.results || [],
          localAds: ads?.results || [],
          settings: settingsObj
        }
      };
    } catch (err: any) {
      console.error('Error fetching initial-data:', err);
      return {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=30' },
        data: {
          banners: [],
          productCategories: [],
          serviceCategories: [],
          featuredStores: [],
          featuredProducts: [],
          featuredProviders: [],
          localAds: [],
          settings: { ...DEFAULT_DISPLAY_SETTINGS }
        }
      };
    }
  }

  // GET /api/public/legal (Single source of truth for Legal, LGPD, Company, DPO, Fees & Deadlines)
  if (method === 'GET' && path === '/api/public/legal') {
    const rl = await checkEndpointRateLimit(db, 'pub_legal', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições. Aguarde alguns segundos.' } };
    }

    try {
      const [settingsRows, plansRows] = await Promise.all([
        db.prepare('SELECT key, value FROM platform_settings').all<any>().catch(() => ({ results: [] })),
        db.prepare(`
          SELECT id, name, target_audience, price, billing_period, product_limit,
                 highlight_included, commission_discount_percent, description, features_json
          FROM subscription_plans
          WHERE is_active = 1
          ORDER BY target_audience ASC, price ASC
        `).all<any>().catch(() => ({ results: [] }))
      ]);

      const raw: Record<string, string> = {};
      for (const r of (settingsRows?.results || [])) raw[r.key] = r.value;

      const storeComm = parseFloat(raw.default_commission_rate || '8.0');
      const serviceComm = parseFloat(raw.service_commission_rate || raw.default_commission_rate || '8.0');

      return {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=60' },
        data: {
          legal: {
            platformName: raw.platform_name || 'Shop da Cidade',
            cityName: raw.city_name || 'Canaã dos Carajás',
            cityState: raw.city_state || 'PA',
            companyName: raw.legal_company_name || '',
            cnpj: raw.legal_cnpj || '',
            address: raw.legal_address || '',
            dpoName: raw.dpo_name || '',
            dpoEmail: raw.dpo_email || '',
            dpoPhone: raw.dpo_phone || '',
            officialEmail: raw.official_email || 'atendimento@shopdacidade.com.br',
            officialWhatsapp: raw.official_whatsapp || '',
            docsVersion: raw.legal_docs_version || '2.0',
            effectiveDate: raw.legal_effective_date || '',
            asaasSplitEnabled: raw.asaas_split_enabled === '1',
            feePixDisplay: raw.fee_pix_display || 'Pendente de preenchimento no Painel Admin',
            feeCardDisplay: raw.fee_card_display || 'Pendente de preenchimento no Painel Admin',
            feeWithdrawalDisplay: raw.fee_withdrawal_display || 'Pendente de preenchimento no Painel Admin',
            deliveryDeadlineText:
              raw.delivery_deadline_text ||
              'Definido por cada loja conforme o bairro (estimativa padrão de 20 a 60 minutos em Canaã dos Carajás)',
            cancellationPolicyText:
              raw.cancellation_policy_text ||
              'Direito de arrependimento em até 7 dias corridos após o recebimento, conforme art. 49 do CDC.',
            storeCommissionPercent: Number.isFinite(storeComm) ? storeComm : 8.0,
            serviceCommissionPercent: Number.isFinite(serviceComm) ? serviceComm : 8.0
          },
          plans: plansRows?.results || []
        }
      };
    } catch {
      return {
        status: 200,
        data: {
          legal: {
            platformName: 'Shop da Cidade',
            cityName: 'Canaã dos Carajás',
            cityState: 'PA',
            companyName: '',
            cnpj: '',
            address: '',
            dpoName: '',
            dpoEmail: '',
            dpoPhone: '',
            officialEmail: 'atendimento@shopdacidade.com.br',
            officialWhatsapp: '',
            docsVersion: '2.0',
            effectiveDate: '',
            asaasSplitEnabled: false,
            feePixDisplay: 'Pendente de preenchimento no Painel Admin',
            feeCardDisplay: 'Pendente de preenchimento no Painel Admin',
            feeWithdrawalDisplay: 'Pendente de preenchimento no Painel Admin',
            deliveryDeadlineText: 'Definido por cada loja conforme o bairro em Canaã dos Carajás',
            cancellationPolicyText: 'Direito de arrependimento em até 7 dias corridos após o recebimento (art. 49 do CDC).',
            storeCommissionPercent: 8.0,
            serviceCommissionPercent: 8.0
          },
          plans: []
        }
      };
    }
  }

  // GET /api/public/contact-reveal (Authenticated contact reveal to protect partner phone/WhatsApp from public scraping)
  if (method === 'GET' && path === '/api/public/contact-reveal') {
    if (!user) {
      return { status: 401, data: { error: 'Entre na sua conta para visualizar o telefone e WhatsApp.' } };
    }
    const rl = await checkEndpointRateLimit(db, 'contact_reveal', user.id, 30, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Limite de consultas de contato atingido. Aguarde um minuto.' } };
    }

    const type = query?.type;
    const idOrSlug = String(query?.id || '').trim();
    if (!idOrSlug || (type !== 'store' && type !== 'provider')) {
      return { status: 400, data: { error: 'Parâmetros inválidos.' } };
    }

    if (type === 'store') {
      const store = await db
        .prepare("SELECT phone, whatsapp, instagram FROM stores WHERE (id = ? OR slug = ?) AND status = 'active'")
        .bind(idOrSlug, idOrSlug)
        .first<any>();
      if (!store) return { status: 404, data: { error: 'Loja não encontrada.' } };
      return {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
        data: {
          phone: formatPhoneBR(store.phone),
          whatsapp: formatPhoneBR(store.whatsapp || store.phone),
          instagram: store.instagram || null
        }
      };
    }

    const prov = await db
      .prepare('SELECT phone, whatsapp FROM service_providers WHERE (id = ? OR slug = ?) AND is_approved = 1')
      .bind(idOrSlug, idOrSlug)
      .first<any>();
    if (!prov) return { status: 404, data: { error: 'Prestador não encontrado.' } };
    return {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
      data: {
        phone: formatPhoneBR(prov.phone),
        whatsapp: formatPhoneBR(prov.whatsapp || prov.phone)
      }
    };
  }

  // GET /api/public/db-status (Restricted to Admin + 2FA after initial setup)
  if (method === 'GET' && path === '/api/public/db-status') {
    try {
      const tablesRes = await db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name ASC")
        .all();
      const tableNames = (tablesRes.results as any[]).map(t => t.name);
      const userCountRes = tableNames.includes('users')
        ? await db.prepare('SELECT COUNT(*) as cnt FROM users').first<{ cnt: number }>().catch(() => ({ cnt: 0 }))
        : { cnt: 0 };

      if ((userCountRes?.cnt || 0) > 0) {
        const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
        if (!check.ok) return check.response;
      }

      let storeCount = 0;
      let productCount = 0;
      if (tableNames.includes('stores')) {
        const sRes = await db.prepare('SELECT COUNT(*) as cnt FROM stores').first<{ cnt: number }>();
        storeCount = sRes?.cnt || 0;
      }
      if (tableNames.includes('products')) {
        const pRes = await db.prepare('SELECT COUNT(*) as cnt FROM products').first<{ cnt: number }>();
        productCount = pRes?.cnt || 0;
      }

      return {
        status: 200,
        data: {
          ok: true,
          tables_found: tableNames.length,
          counts: {
            stores: storeCount,
            products: productCount,
            users: userCountRes?.cnt || 0
          },
          is_seeded: tableNames.length >= 15
        }
      };
    } catch (err: any) {
      return {
        status: 500,
        data: { ok: false, error: 'Falha ao consultar estado do banco de dados.' }
      };
    }
  }

  // GET & POST /api/public/setup-db (Protected by Admin + 2FA once any user/admin exists)
  if ((method === 'GET' || method === 'POST') && path === '/api/public/setup-db') {
    try {
      const usersTable = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").first().catch(() => null);
      if (usersTable) {
        const existingUser = await db.prepare('SELECT id FROM users LIMIT 1').first().catch(() => null);
        if (existingUser) {
          const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
          if (!check.ok) return check.response;
        }
      }

      await runSchemaMigration(db);
      const tablesRes = await db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'")
        .all();

      return {
        status: 200,
        data: {
          ok: true,
          success: true,
          message: 'Banco de dados D1 inicializado com sucesso!',
          tables_created: (tablesRes.results as any[]).length
        }
      };
    } catch (err: any) {
      console.error('Setup DB error:', err);
      return {
        status: 500,
        data: { ok: false, success: false, error: 'Falha ao inicializar banco D1.' }
      };
    }
  }

  // GET /api/public/plans
  if (method === 'GET' && path === '/api/public/plans') {
    const rl = await checkEndpointRateLimit(db, 'pub_plans', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições.' } };
    }
    try {
      const { results } = await db
        .prepare(`
          SELECT id, name, target_audience, price, billing_period, product_limit,
                 highlight_included, commission_discount_percent, description, features_json
          FROM subscription_plans
          WHERE is_active = 1
          ORDER BY price ASC
        `)
        .all();
      return { status: 200, headers: { 'Cache-Control': 'public, max-age=120' }, data: { plans: results } };
    } catch {
      return { status: 200, data: { plans: [] } };
    }
  }

  // GET /api/public/settings (Public display & theme only — no internal rates or Pix keys)
  if (method === 'GET' && path === '/api/public/settings') {
    const rl = await checkEndpointRateLimit(db, 'pub_settings', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições.' } };
    }

    try {
      const { results } = await db.prepare('SELECT key, value FROM platform_settings').all();
      const settingsObj = sanitizePublicSettingsMap((results as any[]) || []);
      return {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=60' },
        data: { settings: settingsObj }
      };
    } catch {
      return {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=30' },
        data: { settings: { ...DEFAULT_DISPLAY_SETTINGS } }
      };
    }
  }

  return null;
}
