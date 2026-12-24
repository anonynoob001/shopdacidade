// Cloudflare D1 / SQLite Universal Auto-DDL + Initial Seeds
export const INITIAL_SCHEMA_SQL = `-- Migration 0001: Initial schema for Shop Carajás (Cloudflare D1 SQLite & local SQLite)\n\nCREATE TABLE IF NOT EXISTS users (\n  id TEXT PRIMARY KEY,\n  name TEXT NOT NULL,\n  email TEXT UNIQUE NOT NULL,\n  password_hash TEXT NOT NULL,\n  salt TEXT NOT NULL,\n  phone TEXT,\n  cpf_cnpj TEXT,\n  role TEXT NOT NULL DEFAULT 'cliente',\n  is_active INTEGER NOT NULL DEFAULT 1,\n  email_verified INTEGER NOT NULL DEFAULT 0,\n  two_factor_enabled INTEGER NOT NULL DEFAULT 0,\n  two_factor_secret TEXT,\n  two_factor_backup_codes TEXT,\n  terms_accepted_at DATETIME,\n  terms_version TEXT,\n  privacy_version TEXT,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS user_addresses (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  label TEXT NOT NULL DEFAULT 'Principal',\n  street TEXT NOT NULL,\n  number TEXT NOT NULL,\n  complement TEXT,\n  neighborhood TEXT NOT NULL,\n  city TEXT NOT NULL DEFAULT 'Canaã dos Carajás',\n  state TEXT NOT NULL DEFAULT 'PA',\n  zip_code TEXT NOT NULL DEFAULT '68537-000',\n  reference_point TEXT,\n  is_default INTEGER NOT NULL DEFAULT 0,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS sessions (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  token TEXT UNIQUE NOT NULL,\n  expires_at DATETIME NOT NULL,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS password_resets (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  email TEXT NOT NULL,\n  code TEXT NOT NULL,\n  expires_at DATETIME NOT NULL,\n  used INTEGER NOT NULL DEFAULT 0,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS subscription_plans (\n  id TEXT PRIMARY KEY,\n  name TEXT NOT NULL,\n  target_audience TEXT NOT NULL,\n  price REAL NOT NULL DEFAULT 0,\n  billing_period TEXT NOT NULL DEFAULT 'monthly',\n  product_limit INTEGER NOT NULL DEFAULT 20,\n  highlight_included INTEGER NOT NULL DEFAULT 0,\n  commission_discount_percent REAL NOT NULL DEFAULT 0,\n  description TEXT,\n  features_json TEXT,\n  is_active INTEGER NOT NULL DEFAULT 1,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS stores (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  name TEXT NOT NULL,\n  slug TEXT UNIQUE NOT NULL,\n  logo_url TEXT,\n  banner_url TEXT,\n  description TEXT,\n  category TEXT NOT NULL,\n  phone TEXT,\n  whatsapp TEXT,\n  street TEXT,\n  number TEXT,\n  neighborhood TEXT NOT NULL DEFAULT 'Centro',\n  city TEXT NOT NULL DEFAULT 'Canaã dos Carajás',\n  state TEXT NOT NULL DEFAULT 'PA',\n  zip_code TEXT NOT NULL DEFAULT '68537-000',\n  opening_hours_json TEXT,\n  is_open INTEGER NOT NULL DEFAULT 1,\n  accepts_pickup INTEGER NOT NULL DEFAULT 1,\n  accepts_delivery INTEGER NOT NULL DEFAULT 1,\n  delivery_fee_base REAL NOT NULL DEFAULT 7.00,\n  delivery_time_min TEXT NOT NULL DEFAULT '30-50 min',\n  free_delivery_minimum REAL DEFAULT 150.00,\n  plan_id TEXT,\n  commission_rate_override REAL,\n  theme_color_primary TEXT DEFAULT '#fdca04',\n  theme_color_secondary TEXT DEFAULT '#0f172a',\n  custom_announcement TEXT,\n  instagram TEXT,\n  neighborhood_fees_json TEXT,\n  asaas_wallet_id TEXT,\n  status TEXT NOT NULL DEFAULT 'active',\n  is_featured INTEGER NOT NULL DEFAULT 0,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,\n  FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)\n);\n\nCREATE TABLE IF NOT EXISTS product_categories (\n  id TEXT PRIMARY KEY,\n  name TEXT NOT NULL,\n  slug TEXT UNIQUE NOT NULL,\n  icon TEXT,\n  sort_order INTEGER NOT NULL DEFAULT 0,\n  is_active INTEGER NOT NULL DEFAULT 1\n);\n\nCREATE TABLE IF NOT EXISTS products (\n  id TEXT PRIMARY KEY,\n  store_id TEXT NOT NULL,\n  category_id TEXT NOT NULL,\n  name TEXT NOT NULL,\n  slug TEXT NOT NULL,\n  description TEXT,\n  image_url TEXT,\n  additional_images_json TEXT,\n  sku TEXT,\n  price REAL NOT NULL,\n  promotional_price REAL,\n  stock_quantity INTEGER NOT NULL DEFAULT 0,\n  variations_json TEXT,\n  is_active INTEGER NOT NULL DEFAULT 1,\n  is_featured INTEGER NOT NULL DEFAULT 0,\n  weight_kg REAL DEFAULT 0.5,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,\n  FOREIGN KEY (category_id) REFERENCES product_categories(id)\n);\n\nCREATE TABLE IF NOT EXISTS couriers (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL UNIQUE,\n  vehicle_type TEXT NOT NULL DEFAULT 'moto',\n  license_plate TEXT,\n  document_number TEXT,\n  is_available INTEGER NOT NULL DEFAULT 1,\n  is_approved INTEGER NOT NULL DEFAULT 1,\n  current_location_name TEXT DEFAULT 'Centro',\n  total_deliveries INTEGER NOT NULL DEFAULT 0,\n  balance REAL NOT NULL DEFAULT 0,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS orders (\n  id TEXT PRIMARY KEY,\n  order_code TEXT UNIQUE NOT NULL,\n  user_id TEXT,\n  customer_name TEXT NOT NULL,\n  customer_email TEXT NOT NULL,\n  customer_phone TEXT NOT NULL,\n  customer_cpf_cnpj TEXT,\n  delivery_type TEXT NOT NULL DEFAULT 'delivery',\n  shipping_address_json TEXT,\n  payment_method TEXT NOT NULL DEFAULT 'pix',\n  payment_status TEXT NOT NULL DEFAULT 'pending',\n  asaas_charge_id TEXT,\n  asaas_invoice_url TEXT,\n  pix_code TEXT,\n  pix_qr_base64 TEXT,\n  total_items REAL NOT NULL DEFAULT 0,\n  total_delivery_fee REAL NOT NULL DEFAULT 0,\n  total_discount REAL NOT NULL DEFAULT 0,\n  total_amount REAL NOT NULL DEFAULT 0,\n  coupon_code TEXT,\n  notes TEXT,\n  access_token TEXT,\n  access_token_expires_at DATETIME,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL\n);\n\nCREATE TABLE IF NOT EXISTS sub_orders (\n  id TEXT PRIMARY KEY,\n  sub_order_code TEXT UNIQUE NOT NULL,\n  order_id TEXT NOT NULL,\n  store_id TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'pending',\n  delivery_model TEXT NOT NULL DEFAULT 'store_delivery',\n  store_subtotal REAL NOT NULL DEFAULT 0,\n  delivery_fee REAL NOT NULL DEFAULT 0,\n  commission_rate REAL NOT NULL DEFAULT 8.0,\n  commission_amount REAL NOT NULL DEFAULT 0,\n  store_net_amount REAL NOT NULL DEFAULT 0,\n  courier_id TEXT,\n  courier_fee REAL NOT NULL DEFAULT 0,\n  tracking_notes TEXT,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,\n  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,\n  FOREIGN KEY (courier_id) REFERENCES couriers(id) ON DELETE SET NULL\n);\n\nCREATE TABLE IF NOT EXISTS order_items (\n  id TEXT PRIMARY KEY,\n  sub_order_id TEXT NOT NULL,\n  product_id TEXT NOT NULL,\n  product_name TEXT NOT NULL,\n  product_image TEXT,\n  product_sku TEXT,\n  unit_price REAL NOT NULL,\n  quantity INTEGER NOT NULL DEFAULT 1,\n  subtotal REAL NOT NULL,\n  selected_variation TEXT,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (sub_order_id) REFERENCES sub_orders(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS deliveries (\n  id TEXT PRIMARY KEY,\n  sub_order_id TEXT NOT NULL UNIQUE,\n  courier_id TEXT,\n  status TEXT NOT NULL DEFAULT 'waiting_courier',\n  pickup_address TEXT NOT NULL,\n  delivery_address TEXT NOT NULL,\n  delivery_fee REAL NOT NULL DEFAULT 10.0,\n  courier_earnings REAL NOT NULL DEFAULT 8.0,\n  platform_fee REAL NOT NULL DEFAULT 2.0,\n  customer_contact TEXT NOT NULL,\n  pickup_time DATETIME,\n  delivered_time DATETIME,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (sub_order_id) REFERENCES sub_orders(id) ON DELETE CASCADE,\n  FOREIGN KEY (courier_id) REFERENCES couriers(id) ON DELETE SET NULL\n);\n\nCREATE TABLE IF NOT EXISTS service_categories (\n  id TEXT PRIMARY KEY,\n  name TEXT NOT NULL,\n  slug TEXT UNIQUE NOT NULL,\n  icon TEXT,\n  description TEXT,\n  sort_order INTEGER NOT NULL DEFAULT 0,\n  is_active INTEGER NOT NULL DEFAULT 1\n);\n\nCREATE TABLE IF NOT EXISTS service_providers (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL UNIQUE,\n  business_name TEXT NOT NULL,\n  slug TEXT UNIQUE NOT NULL,\n  photo_url TEXT,\n  category_id TEXT NOT NULL,\n  specialty TEXT NOT NULL,\n  description TEXT,\n  phone TEXT,\n  whatsapp TEXT,\n  neighborhoods_json TEXT,\n  starting_price REAL DEFAULT 0,\n  availability_status TEXT NOT NULL DEFAULT 'available',\n  is_approved INTEGER NOT NULL DEFAULT 1,\n  is_featured INTEGER NOT NULL DEFAULT 0,\n  portfolio_json TEXT,\n  rating_average REAL NOT NULL DEFAULT 5.0,\n  total_reviews INTEGER NOT NULL DEFAULT 0,\n  asaas_wallet_id TEXT,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,\n  FOREIGN KEY (category_id) REFERENCES service_categories(id)\n);\n\nCREATE TABLE IF NOT EXISTS quote_requests (\n  id TEXT PRIMARY KEY,\n  quote_code TEXT UNIQUE NOT NULL,\n  user_id TEXT NOT NULL,\n  provider_id TEXT NOT NULL,\n  service_title TEXT NOT NULL,\n  description TEXT NOT NULL,\n  neighborhood TEXT NOT NULL,\n  preferred_date TEXT,\n  urgency TEXT NOT NULL DEFAULT 'media',\n  photos_json TEXT,\n  status TEXT NOT NULL DEFAULT 'pending',\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,\n  FOREIGN KEY (provider_id) REFERENCES service_providers(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS quote_proposals (\n  id TEXT PRIMARY KEY,\n  quote_request_id TEXT NOT NULL,\n  provider_id TEXT NOT NULL,\n  proposal_text TEXT NOT NULL,\n  estimated_price REAL NOT NULL,\n  materials_included INTEGER NOT NULL DEFAULT 0,\n  estimated_days INTEGER NOT NULL DEFAULT 1,\n  valid_until DATE,\n  status TEXT NOT NULL DEFAULT 'pending',\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (quote_request_id) REFERENCES quote_requests(id) ON DELETE CASCADE,\n  FOREIGN KEY (provider_id) REFERENCES service_providers(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS service_schedules (\n  id TEXT PRIMARY KEY,\n  provider_id TEXT NOT NULL,\n  user_id TEXT NOT NULL,\n  client_name TEXT NOT NULL,\n  client_phone TEXT NOT NULL,\n  service_name TEXT NOT NULL,\n  scheduled_date TEXT NOT NULL,\n  scheduled_time_slot TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'requested',\n  notes TEXT,\n  total_price REAL,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (provider_id) REFERENCES service_providers(id) ON DELETE CASCADE,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS reviews (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  target_type TEXT NOT NULL,\n  target_id TEXT NOT NULL,\n  order_or_service_id TEXT,\n  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),\n  comment TEXT,\n  is_verified INTEGER NOT NULL DEFAULT 1,\n  is_published INTEGER NOT NULL DEFAULT 1,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS coupons (\n  id TEXT PRIMARY KEY,\n  code TEXT UNIQUE NOT NULL,\n  description TEXT,\n  discount_type TEXT NOT NULL DEFAULT 'percent',\n  discount_value REAL NOT NULL DEFAULT 0,\n  min_order_amount REAL NOT NULL DEFAULT 0,\n  max_discount_amount REAL,\n  store_id TEXT,\n  usage_limit INTEGER,\n  used_count INTEGER NOT NULL DEFAULT 0,\n  first_purchase_only INTEGER NOT NULL DEFAULT 0,\n  expires_at DATETIME,\n  is_active INTEGER NOT NULL DEFAULT 1,\n  created_by TEXT,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS coupon_usages (\n  id TEXT PRIMARY KEY,\n  coupon_id TEXT NOT NULL,\n  order_id TEXT NOT NULL,\n  user_id TEXT,\n  discount_amount REAL NOT NULL DEFAULT 0,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE CASCADE,\n  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS favorites (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  target_type TEXT NOT NULL,\n  target_id TEXT NOT NULL,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  UNIQUE(user_id, target_type, target_id),\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS user_subscriptions (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  target_id TEXT NOT NULL,\n  plan_id TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'active',\n  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  expires_at DATETIME NOT NULL,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,\n  FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)\n);\n\nCREATE TABLE IF NOT EXISTS promotional_banners (\n  id TEXT PRIMARY KEY,\n  title TEXT NOT NULL,\n  subtitle TEXT,\n  image_url TEXT NOT NULL,\n  link_url TEXT,\n  target_type TEXT NOT NULL DEFAULT 'store',\n  position INTEGER NOT NULL DEFAULT 0,\n  is_active INTEGER NOT NULL DEFAULT 1,\n  start_date DATE,\n  end_date DATE,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS sponsored_highlights (\n  id TEXT PRIMARY KEY,\n  target_type TEXT NOT NULL,\n  target_id TEXT NOT NULL,\n  title TEXT NOT NULL,\n  badge_label TEXT DEFAULT 'Patrocinado',\n  starts_at DATETIME NOT NULL,\n  expires_at DATETIME NOT NULL,\n  is_active INTEGER NOT NULL DEFAULT 1,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS local_ads (\n  id TEXT PRIMARY KEY,\n  advertiser_name TEXT NOT NULL,\n  title TEXT NOT NULL,\n  image_url TEXT NOT NULL,\n  click_url TEXT,\n  impressions_count INTEGER NOT NULL DEFAULT 0,\n  clicks_count INTEGER NOT NULL DEFAULT 0,\n  is_active INTEGER NOT NULL DEFAULT 1,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS platform_settings (\n  key TEXT PRIMARY KEY,\n  value TEXT NOT NULL,\n  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS audit_logs (\n  id TEXT PRIMARY KEY,\n  user_id TEXT,\n  user_name TEXT,\n  action TEXT NOT NULL,\n  entity_type TEXT NOT NULL,\n  entity_id TEXT,\n  details_json TEXT,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE IF NOT EXISTS notifications (\n  id TEXT PRIMARY KEY,\n  user_id TEXT NOT NULL,\n  title TEXT NOT NULL,\n  message TEXT NOT NULL,\n  link_url TEXT,\n  is_read INTEGER NOT NULL DEFAULT 0,\n  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE\n);\n\nCREATE TABLE IF NOT EXISTS auth_state (\n  key TEXT PRIMARY KEY,\n  value TEXT NOT NULL,\n  expires_at INTEGER NOT NULL\n);\n\nCREATE INDEX IF NOT EXISTS idx_products_store ON products(store_id);\nCREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);\nCREATE INDEX IF NOT EXISTS idx_stores_slug ON stores(slug);\nCREATE INDEX IF NOT EXISTS idx_sub_orders_order ON sub_orders(order_id);\nCREATE INDEX IF NOT EXISTS idx_sub_orders_store ON sub_orders(store_id);\nCREATE INDEX IF NOT EXISTS idx_sub_orders_status ON sub_orders(status);\nCREATE INDEX IF NOT EXISTS idx_deliveries_courier ON deliveries(courier_id);\nCREATE INDEX IF NOT EXISTS idx_quote_requests_provider ON quote_requests(provider_id);\nCREATE INDEX IF NOT EXISTS idx_quote_requests_user ON quote_requests(user_id);\nCREATE INDEX IF NOT EXISTS idx_service_schedules_provider ON service_schedules(provider_id);\nCREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target_type, target_id);\nCREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);\nCREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code);\nCREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);\nCREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);\n\nINSERT OR IGNORE INTO platform_settings (key, value) VALUES\n('platform_name', 'Shop da Cidade'),\n('site_tagline', 'O Shopping Virtual da Sua Cidade'),\n('city_name', 'Canaã dos Carajás'),\n('city_state', 'PA'),\n('primary_color', '#0047F7'),\n('secondary_color', '#071536'),\n('accent_color', '#FA4802'),\n('official_whatsapp', ''),\n('official_email', ''),\n('default_commission_rate', '8.0'),\n('service_commission_rate', '8.0'),\n('asaas_split_enabled', '0'),\n('fee_pix_display', 'Pendente de preenchimento no Painel Admin'),\n('fee_card_display', 'Pendente de preenchimento no Painel Admin'),\n('fee_withdrawal_display', 'Pendente de preenchimento no Painel Admin'),\n('delivery_deadline_text', 'Definido por cada loja conforme o bairro (estimativa padrão de 20 a 60 minutos em Canaã dos Carajás)'),\n('cancellation_policy_text', 'Direito de arrependimento em até 7 dias corridos após o recebimento, conforme art. 49 do CDC.'),\n('legal_company_name', ''),\n('legal_cnpj', ''),\n('legal_address', ''),\n('dpo_name', ''),\n('dpo_email', ''),\n('dpo_phone', ''),\n('legal_docs_version', '2.0'),\n('legal_effective_date', ''),\n('pix_key', ''),\n('pix_key_type', 'email'),\n('pix_beneficiary', ''),\n('pix_city', 'CANAA DOS CARAJAS'),\n('free_delivery_active', '1'),\n('courier_base_fee', '8.00'),\n('asaas_environment', 'sandbox'),\n('asaas_api_key', ''),\n('banner_notice', 'Bem-vindo ao Shop da Cidade em Canaã dos Carajás! Conectando você ao comércio e serviços da nossa terra.');\n\nINSERT OR IGNORE INTO subscription_plans (id, name, target_audience, price, billing_period, product_limit, highlight_included, commission_discount_percent, description, features_json) VALUES\n('plan_store_free', 'Lojista Inicial', 'lojista', 0, 'free', 25, 0, 0, 'Ideal para pequenos comércios e lojas iniciando as vendas online em Canaã.', '[\"Até 25 produtos ativos\",\"Receba pedidos com entrega e retirada\",\"Painel de vendas completo\",\"Comissão padrão\"]'),\n('plan_store_pro', 'Lojista Pro Canaã', 'lojista', 79.90, 'monthly', 250, 1, 3.0, 'Para lojas consolidadas com alto volume de vendas e destaque na plataforma.', '[\"Até 250 produtos cadastrados\",\"Desconto de 3 p.p. na comissão padrão\",\"Selo de Loja Oficial\",\"Destaque prioritário na página inicial\",\"Suporte WhatsApp dedicado\"]'),\n('plan_pro_free', 'Profissional Autônomo', 'prestador', 0, 'free', 5, 0, 0, 'Receba pedidos de orçamento e clientes de toda a cidade sem mensalidade.', '[\"Perfil profissional verificado\",\"Receba até 15 orçamentos por mês\",\"Agenda básica\",\"Avaliações de clientes\"]'),\n('plan_pro_vip', 'Prestador VIP & Destaque', 'prestador', 49.90, 'monthly', 20, 1, 0, 'Para profissionais e empresas que desejam máxima visibilidade e clientes diários.', '[\"Destaque no topo da categoria\",\"Orçamentos ilimitados\",\"Galeria de fotos de obras/serviços\",\"Selo Profissional Verificado\",\"Agendamento online direto\"]');\n\nINSERT OR IGNORE INTO product_categories (id, name, slug, icon, sort_order) VALUES\n('cat_construcao', 'Construção & Reforma', 'construcao-e-reforma', 'Hammer', 1),\n('cat_supermercado', 'Supermercado & Bebidas', 'supermercado-e-bebidas', 'ShoppingCart', 2),\n('cat_eletronicos', 'Eletrônicos & Informática', 'eletronicos-e-informatica', 'Smartphone', 3),\n('cat_moda', 'Moda & Calçados', 'moda-e-calcados', 'Shirt', 4),\n('cat_casa', 'Casa, Decoração & Móveis', 'casa-decoracao', 'Home', 5),\n('cat_farmacia', 'Farmácia & Beleza', 'farmacia-e-beleza', 'HeartPulse', 6),\n('cat_auto', 'Auto & Moto Peças', 'auto-moto', 'Car', 7),\n('cat_pet', 'Pet Shop & Agro', 'pet-shop-agro', 'PawPrint', 8);\n\nINSERT OR IGNORE INTO service_categories (id, name, slug, icon, description, sort_order) VALUES\n('scat_saude', 'Óticas, Clínicas & Saúde', 'saude-e-oticas', 'HeartPulse', 'Exames de vista, óculos de grau, consultas odontológicas e exames laboratoriais.', 1),\n('scat_climatizacao', 'Climatização & Ar-Condicionado', 'climatizacao-ar-condicionado', 'Wind', 'Instalação, limpeza e conserto de ar condicionado split em Canaã.', 2),\n('scat_eletrica', 'Eletricista Residencial & Padrão', 'eletricista-residencial', 'Zap', 'Instalações elétricas, quadros de energia e padrão Equatorial.', 3),\n('scat_beleza', 'Barbearias & Salões de Beleza', 'beleza-e-estetica', 'Sparkles', 'Cortes modernos, barboterapia, manicure, pedicure e estética facial.', 4),\n('scat_hidraulica', 'Encanador & Hidráulica', 'encanador-hidraulica', 'Wrench', 'Conserto de vazamentos, bombas d’água e instalações hidráulicas.', 5),\n('scat_obras', 'Pedreiros, Pintores & Reformas', 'pedreiros-pintores-reformas', 'Paintbrush', 'Construção, assentamento de pisos, porcelanato e pintura geral.', 6),\n('scat_limpeza', 'Diaristas, Faxina & Pós-Obra', 'diaristas-faxina', 'Sparkles', 'Profissionais de limpeza residencial, comercial e pós-obra.', 7);\n`;

export function splitSqlStatements(sqlScript: string): string[] {
  const noBlock = sqlScript.replace(/\/\*[\s\S]*?\*\//g, '');
  const noLine = noBlock.replace(/--[^\r\n]*/g, '');
  return noLine
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

async function ensureTableColumns(db: any, table: string, cols: Array<[string, string]>): Promise<void> {
  try {
    const info = await db.prepare(`PRAGMA table_info(${table})`).all();
    const rows = (info?.results || []) as Array<{ name?: string }>;
    if (rows.length === 0) return;
    const existing = new Set(rows.map(r => r.name).filter(Boolean));
    for (const [col, def] of cols) {
      if (!existing.has(col)) {
        try {
          await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`).run();
        } catch (_) {}
      }
    }
  } catch (_) {}
}

export async function ensureIncrementalSchema(db: any): Promise<void> {
  await ensureTableColumns(db, 'users', [
    ['cpf_cnpj', 'TEXT'],
    ['email_verified', 'INTEGER DEFAULT 0'],
    ['two_factor_enabled', 'INTEGER DEFAULT 0'],
    ['two_factor_secret', 'TEXT'],
    ['two_factor_backup_codes', 'TEXT'],
    ['terms_accepted_at', 'DATETIME'],
    ['terms_version', 'TEXT'],
    ['privacy_version', 'TEXT']
  ]);

  await ensureTableColumns(db, 'stores', [
    ['opening_hours_json', 'TEXT'],
    ['neighborhood_fees_json', 'TEXT'],
    ['asaas_wallet_id', 'TEXT'],
    ['theme_color_primary', "TEXT DEFAULT '#fdca04'"],
    ['theme_color_secondary', "TEXT DEFAULT '#0f172a'"],
    ['custom_announcement', 'TEXT'],
    ['instagram', 'TEXT']
  ]);

  await ensureTableColumns(db, 'service_providers', [
    ['asaas_wallet_id', 'TEXT']
  ]);

  await ensureTableColumns(db, 'orders', [
    ['customer_cpf_cnpj', 'TEXT'],
    ['asaas_charge_id', 'TEXT'],
    ['asaas_invoice_url', 'TEXT'],
    ['coupon_code', 'TEXT'],
    ['access_token', 'TEXT'],
    ['access_token_expires_at', 'DATETIME']
  ]);

  await ensureTableColumns(db, 'service_schedules', [
    ['total_price', 'REAL']
  ]);

  await ensureTableColumns(db, 'platform_settings', [
    ['updated_at', 'DATETIME DEFAULT CURRENT_TIMESTAMP']
  ]);

  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS coupons (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        description TEXT,
        discount_type TEXT NOT NULL DEFAULT 'percent',
        discount_value REAL NOT NULL DEFAULT 0,
        min_order_amount REAL NOT NULL DEFAULT 0,
        max_discount_amount REAL,
        store_id TEXT,
        usage_limit INTEGER,
        used_count INTEGER NOT NULL DEFAULT 0,
        first_purchase_only INTEGER NOT NULL DEFAULT 0,
        expires_at DATETIME,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `).run();
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS coupon_usages (
        id TEXT PRIMARY KEY,
        coupon_id TEXT NOT NULL,
        order_id TEXT NOT NULL,
        user_id TEXT,
        discount_amount REAL NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE CASCADE,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
      )
    `).run();
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS favorites (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, target_type, target_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `).run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read)').run();
  } catch (_) {}

  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        code TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `).run();
  } catch (_) {}

  try {
    const info = await db.prepare('PRAGMA table_info(auth_state)').all();
    const rows = (info?.results || []) as Array<{ name?: string }>;
    if (rows.length > 0 && !rows.some(r => r.name === 'value')) {
      await db.prepare('DROP TABLE IF EXISTS auth_state').run();
    }
  } catch (_) {}

  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS auth_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      )
    `).run();
  } catch (_) {}

  try {
    await db.prepare("UPDATE platform_settings SET value = '' WHERE key = 'official_whatsapp' AND value = '(94) 99123-4567'").run();
    await db.prepare("UPDATE platform_settings SET value = '' WHERE key = 'pix_key' AND value IN ('financeiro@shopdacidade.com.br', 'financeiro@shopcarajas.com.br')").run();
    await db.prepare("UPDATE platform_settings SET value = '' WHERE key = 'pix_beneficiary' AND value IN ('SHOP DA CIDADE LTDA', 'SHOP CARAJAS LTDA')").run();
  } catch (_) {}

  // Ensure new legal / fee configuration keys exist without overwriting admin values
  const defaultNewKeys: Array<[string, string]> = [
    ['service_commission_rate', '8.0'],
    ['asaas_split_enabled', '0'],
    ['fee_pix_display', 'Pendente de preenchimento no Painel Admin'],
    ['fee_card_display', 'Pendente de preenchimento no Painel Admin'],
    ['fee_withdrawal_display', 'Pendente de preenchimento no Painel Admin'],
    ['delivery_deadline_text', 'Definido por cada loja conforme o bairro (estimativa padrão de 20 a 60 minutos em Canaã dos Carajás)'],
    ['cancellation_policy_text', 'Direito de arrependimento em até 7 dias corridos após o recebimento, conforme art. 49 do CDC.'],
    ['legal_company_name', ''],
    ['legal_cnpj', ''],
    ['legal_address', ''],
    ['dpo_name', ''],
    ['dpo_email', ''],
    ['dpo_phone', ''],
    ['legal_docs_version', '2.0'],
    ['legal_effective_date', '']
  ];
  for (const [k, v] of defaultNewKeys) {
    try {
      await db.prepare('INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)').bind(k, v).run();
    } catch (_) {}
  }
}

export async function runSchemaMigration(db: any): Promise<{ success: boolean; totalExecuted: number }> {
  const statements = splitSqlStatements(INITIAL_SCHEMA_SQL);
  let totalExecuted = 0;

  for (const sql of statements) {
    try {
      await db.prepare(sql).run();
      totalExecuted++;
    } catch {
      try {
        await db.exec(sql);
        totalExecuted++;
      } catch (err: any) {
        // Normal for IF NOT EXISTS or INSERT OR IGNORE
      }
    }
  }

  await ensureIncrementalSchema(db);

  try {
    await db.prepare("INSERT OR IGNORE INTO platform_settings (key, value) VALUES ('primary_color', '#0047F7')").run();
    await db.prepare("INSERT OR IGNORE INTO platform_settings (key, value) VALUES ('secondary_color', '#071536')").run();
    await db.prepare("INSERT OR IGNORE INTO platform_settings (key, value) VALUES ('accent_color', '#FA4802')").run();
  } catch (_) {}

  return { success: true, totalExecuted };
}


