PRAGMA foreign_keys = OFF;
-- Migration 0001: Initial schema for Shop Carajás (Cloudflare D1 SQLite & local SQLite)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  phone TEXT,
  cpf_cnpj TEXT,
  role TEXT NOT NULL DEFAULT 'cliente', -- cliente, lojista, prestador, admin, superadmin
  is_active INTEGER NOT NULL DEFAULT 1,
  email_verified INTEGER NOT NULL DEFAULT 0,
  two_factor_enabled INTEGER NOT NULL DEFAULT 0,
  two_factor_secret TEXT,
  two_factor_backup_codes TEXT,
  terms_accepted_at DATETIME,
  terms_version TEXT,
  privacy_version TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Principal', -- Casa, Trabalho, etc.
  street TEXT NOT NULL,
  number TEXT NOT NULL,
  complement TEXT,
  neighborhood TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Canaã dos Carajás',
  state TEXT NOT NULL DEFAULT 'PA',
  zip_code TEXT NOT NULL DEFAULT '68537-000',
  reference_point TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token TEXT UNIQUE NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_audience TEXT NOT NULL, -- lojista, prestador
  price REAL NOT NULL DEFAULT 0,
  billing_period TEXT NOT NULL DEFAULT 'monthly', -- monthly, yearly, free
  product_limit INTEGER NOT NULL DEFAULT 20,
  highlight_included INTEGER NOT NULL DEFAULT 0,
  commission_discount_percent REAL NOT NULL DEFAULT 0,
  description TEXT,
  features_json TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  logo_url TEXT,
  banner_url TEXT,
  description TEXT,
  category TEXT NOT NULL,
  phone TEXT,
  whatsapp TEXT,
  street TEXT,
  number TEXT,
  neighborhood TEXT NOT NULL DEFAULT 'Centro',
  city TEXT NOT NULL DEFAULT 'Canaã dos Carajás',
  state TEXT NOT NULL DEFAULT 'PA',
  zip_code TEXT NOT NULL DEFAULT '68537-000',
  opening_hours_json TEXT,
  is_open INTEGER NOT NULL DEFAULT 1,
  accepts_pickup INTEGER NOT NULL DEFAULT 1,
  accepts_delivery INTEGER NOT NULL DEFAULT 1,
  delivery_fee_base REAL NOT NULL DEFAULT 7.00,
  delivery_time_min TEXT NOT NULL DEFAULT '30-50 min',
  free_delivery_minimum REAL DEFAULT 150.00,
  plan_id TEXT,
  commission_rate_override REAL,
  theme_color_primary TEXT DEFAULT '#fdca04',
  theme_color_secondary TEXT DEFAULT '#0f172a',
  custom_announcement TEXT,
  instagram TEXT,
  neighborhood_fees_json TEXT,
  asaas_wallet_id TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- pending, active, suspended
  is_featured INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
);

CREATE TABLE IF NOT EXISTS product_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  icon TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  additional_images_json TEXT,
  sku TEXT,
  price REAL NOT NULL,
  promotional_price REAL,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  variations_json TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  weight_kg REAL DEFAULT 0.5,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES product_categories(id)
);

CREATE TABLE IF NOT EXISTS couriers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL DEFAULT 'moto', -- moto, bicicleta, carro
  license_plate TEXT,
  document_number TEXT,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_approved INTEGER NOT NULL DEFAULT 1,
  current_location_name TEXT DEFAULT 'Centro',
  total_deliveries INTEGER NOT NULL DEFAULT 0,
  balance REAL NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_code TEXT UNIQUE NOT NULL,
  user_id TEXT,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_cpf_cnpj TEXT,
  delivery_type TEXT NOT NULL DEFAULT 'delivery', -- delivery, pickup
  shipping_address_json TEXT,
  payment_method TEXT NOT NULL DEFAULT 'pix', -- pix, delivery_cash, delivery_card, credit_card
  payment_status TEXT NOT NULL DEFAULT 'pending', -- pending, confirmed, failed, refunded
  asaas_charge_id TEXT,
  pix_code TEXT,
  pix_qr_base64 TEXT,
  total_items REAL NOT NULL DEFAULT 0,
  total_delivery_fee REAL NOT NULL DEFAULT 0,
  total_discount REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  notes TEXT,
  access_token TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sub_orders (
  id TEXT PRIMARY KEY,
  sub_order_code TEXT UNIQUE NOT NULL,
  order_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, preparing, ready_for_pickup, out_for_delivery, delivered, cancelled
  delivery_model TEXT NOT NULL DEFAULT 'store_delivery', -- store_delivery, platform_courier, pickup
  store_subtotal REAL NOT NULL DEFAULT 0,
  delivery_fee REAL NOT NULL DEFAULT 0,
  commission_rate REAL NOT NULL DEFAULT 8.0,
  commission_amount REAL NOT NULL DEFAULT 0,
  store_net_amount REAL NOT NULL DEFAULT 0,
  courier_id TEXT,
  courier_fee REAL NOT NULL DEFAULT 0,
  tracking_notes TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT,
  FOREIGN KEY (courier_id) REFERENCES couriers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  sub_order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  product_image TEXT,
  product_sku TEXT,
  unit_price REAL NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  subtotal REAL NOT NULL,
  selected_variation TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (sub_order_id) REFERENCES sub_orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  sub_order_id TEXT NOT NULL UNIQUE,
  courier_id TEXT,
  status TEXT NOT NULL DEFAULT 'waiting_courier', -- waiting_courier, offered, accepted, heading_to_store, picked_up, in_transit, delivered, cancelled
  pickup_address TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  delivery_fee REAL NOT NULL DEFAULT 10.0,
  courier_earnings REAL NOT NULL DEFAULT 8.0,
  platform_fee REAL NOT NULL DEFAULT 2.0,
  customer_contact TEXT NOT NULL,
  pickup_time DATETIME,
  delivered_time DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (sub_order_id) REFERENCES sub_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (courier_id) REFERENCES couriers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS service_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  icon TEXT,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS service_providers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  business_name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  photo_url TEXT,
  category_id TEXT NOT NULL,
  specialty TEXT NOT NULL,
  description TEXT,
  phone TEXT,
  whatsapp TEXT,
  neighborhoods_json TEXT, -- array of covered neighborhoods
  starting_price REAL DEFAULT 0,
  availability_status TEXT NOT NULL DEFAULT 'available', -- available, busy, away
  is_approved INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  portfolio_json TEXT, -- array of photo items
  rating_average REAL NOT NULL DEFAULT 5.0,
  total_reviews INTEGER NOT NULL DEFAULT 0,
  asaas_wallet_id TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES service_categories(id)
);

CREATE TABLE IF NOT EXISTS quote_requests (
  id TEXT PRIMARY KEY,
  quote_code TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  service_title TEXT NOT NULL,
  description TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  preferred_date TEXT,
  urgency TEXT NOT NULL DEFAULT 'media', -- baixa, media, alta, urgente
  photos_json TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, answered, accepted, rejected, expired
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (provider_id) REFERENCES service_providers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS quote_proposals (
  id TEXT PRIMARY KEY,
  quote_request_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  proposal_text TEXT NOT NULL,
  estimated_price REAL NOT NULL,
  materials_included INTEGER NOT NULL DEFAULT 0,
  estimated_days INTEGER NOT NULL DEFAULT 1,
  valid_until DATE,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, accepted, rejected
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_request_id) REFERENCES quote_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (provider_id) REFERENCES service_providers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS service_schedules (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  service_name TEXT NOT NULL,
  scheduled_date TEXT NOT NULL, -- YYYY-MM-DD
  scheduled_time_slot TEXT NOT NULL, -- 09:00, 14:00, etc.
  status TEXT NOT NULL DEFAULT 'requested', -- requested, confirmed, completed, cancelled
  total_price REAL,
  notes TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (provider_id) REFERENCES service_providers(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL, -- store, provider
  target_id TEXT NOT NULL,
  order_or_service_id TEXT,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  is_verified INTEGER NOT NULL DEFAULT 1,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_id TEXT NOT NULL, -- store_id or provider_id
  plan_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active, past_due, canceled
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
);

CREATE TABLE IF NOT EXISTS promotional_banners (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT,
  image_url TEXT NOT NULL,
  link_url TEXT,
  target_type TEXT NOT NULL DEFAULT 'store',
  position INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  start_date DATE,
  end_date DATE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sponsored_highlights (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL, -- store, provider, product
  target_id TEXT NOT NULL,
  title TEXT NOT NULL,
  badge_label TEXT DEFAULT 'Patrocinado',
  starts_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_ads (
  id TEXT PRIMARY KEY,
  advertiser_name TEXT NOT NULL,
  title TEXT NOT NULL,
  image_url TEXT NOT NULL,
  click_url TEXT,
  impressions_count INTEGER NOT NULL DEFAULT 0,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  user_name TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link_url TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  code TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Indices for high performance
CREATE INDEX IF NOT EXISTS idx_products_store ON products(store_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_stores_slug ON stores(slug);
CREATE INDEX IF NOT EXISTS idx_sub_orders_order ON sub_orders(order_id);
CREATE INDEX IF NOT EXISTS idx_sub_orders_store ON sub_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_sub_orders_status ON sub_orders(status);
CREATE INDEX IF NOT EXISTS idx_deliveries_courier ON deliveries(courier_id);
CREATE INDEX IF NOT EXISTS idx_quote_requests_provider ON quote_requests(provider_id);
CREATE INDEX IF NOT EXISTS idx_quote_requests_user ON quote_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_service_schedules_provider ON service_schedules(provider_id);
CREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);


-- ==========================================
-- SEED DATA (Shop da Cidade - Canaã dos Carajás, PA)
-- ==========================================

INSERT OR IGNORE INTO platform_settings (key, value) VALUES
('platform_name', 'Shop da Cidade'),
('site_tagline', 'O Shopping Virtual da Sua Cidade'),
('city_name', 'Canaã dos Carajás'),
('city_state', 'PA'),
('primary_color', '#0047F7'),
('secondary_color', '#071536'),
('accent_color', '#FA4802'),
('official_whatsapp', ''),
('official_email', ''),
('default_commission_rate', '8.0'),
('service_commission_rate', '8.0'),
('asaas_split_enabled', '0'),
('fee_pix_display', 'Pendente de preenchimento no Painel Admin'),
('fee_card_display', 'Pendente de preenchimento no Painel Admin'),
('fee_withdrawal_display', 'Pendente de preenchimento no Painel Admin'),
('delivery_deadline_text', 'Definido por cada loja conforme o bairro (estimativa padrão de 20 a 60 minutos em Canaã dos Carajás)'),
('cancellation_policy_text', 'Direito de arrependimento em até 7 dias corridos após o recebimento, conforme art. 49 do CDC.'),
('legal_company_name', ''),
('legal_cnpj', ''),
('legal_address', ''),
('dpo_name', ''),
('dpo_email', ''),
('dpo_phone', ''),
('legal_docs_version', '2.0'),
('legal_effective_date', ''),
('pix_key', ''),
('pix_key_type', 'email'),
('pix_beneficiary', ''),
('pix_city', 'CANAA DOS CARAJAS'),
('free_delivery_active', '1'),
('courier_base_fee', '8.00'),
('asaas_environment', 'sandbox'),
('asaas_api_key', ''),
('banner_notice', 'Bem-vindo ao Shop da Cidade em Canaã dos Carajás! Conectando você ao comércio e serviços da nossa terra.');

INSERT OR IGNORE INTO subscription_plans (id, name, target_audience, price, billing_period, product_limit, highlight_included, commission_discount_percent, description, features_json) VALUES
('plan_store_free', 'Lojista Inicial', 'lojista', 0, 'free', 25, 0, 0, 'Ideal para pequenos comércios e lojas iniciando as vendas online em Canaã.', '["Até 25 produtos ativos","Receba pedidos com entrega e retirada","Painel de vendas completo","Comissão padrão"]'),
('plan_store_pro', 'Lojista Pro Canaã', 'lojista', 79.90, 'monthly', 250, 1, 3.0, 'Para lojas consolidadas com alto volume de vendas e destaque na plataforma.', '["Até 250 produtos cadastrados","Desconto de 3 p.p. na comissão padrão","Selo de Loja Oficial","Destaque prioritário na página inicial","Suporte WhatsApp dedicado"]'),
('plan_pro_free', 'Profissional Autônomo', 'prestador', 0, 'free', 5, 0, 0, 'Receba pedidos de orçamento e clientes de toda a cidade sem mensalidade.', '["Perfil profissional verificado","Receba até 15 orçamentos por mês","Agenda básica","Avaliações de clientes"]'),
('plan_pro_vip', 'Prestador VIP & Destaque', 'prestador', 49.90, 'monthly', 20, 1, 0, 'Para profissionais e empresas que desejam máxima visibilidade e clientes diários.', '["Destaque no topo da categoria","Orçamentos ilimitados","Galeria de fotos de obras/serviços","Selo Profissional Verificado","Agendamento online direto"]');

INSERT OR IGNORE INTO product_categories (id, name, slug, icon, sort_order) VALUES
('cat_construcao', 'Construção & Reforma', 'construcao-e-reforma', 'Hammer', 1),
('cat_supermercado', 'Supermercado & Bebidas', 'supermercado-e-bebidas', 'ShoppingCart', 2),
('cat_eletronicos', 'Eletrônicos & Informática', 'eletronicos-e-informatica', 'Smartphone', 3),
('cat_moda', 'Moda & Calçados', 'moda-e-calcados', 'Shirt', 4),
('cat_casa', 'Casa, Decoração & Móveis', 'casa-decoracao', 'Home', 5),
('cat_farmacia', 'Farmácia & Beleza', 'farmacia-e-beleza', 'HeartPulse', 6),
('cat_auto', 'Auto & Moto Peças', 'auto-moto', 'Car', 7),
('cat_pet', 'Pet Shop & Agro', 'pet-shop-agro', 'PawPrint', 8);

INSERT OR IGNORE INTO service_categories (id, name, slug, icon, description, sort_order) VALUES
('scat_saude', 'Óticas, Clínicas & Saúde', 'saude-e-oticas', 'HeartPulse', 'Exames de vista, óculos de grau, consultas odontológicas e exames laboratoriais.', 1),
('scat_climatizacao', 'Climatização & Ar-Condicionado', 'climatizacao-ar-condicionado', 'Wind', 'Instalação, limpeza e conserto de ar condicionado split em Canaã.', 2),
('scat_eletrica', 'Eletricista Residencial & Padrão', 'eletricista-residencial', 'Zap', 'Instalações elétricas, quadros de energia e padrão Equatorial.', 3),
('scat_beleza', 'Barbearias & Salões de Beleza', 'beleza-e-estetica', 'Sparkles', 'Cortes modernos, barboterapia, manicure, pedicure e estética facial.', 4),
('scat_hidraulica', 'Encanador & Hidráulica', 'encanador-hidraulica', 'Wrench', 'Conserto de vazamentos, bombas d’água e instalações hidráulicas.', 5),
('scat_obras', 'Pedreiros, Pintores & Reformas', 'pedreiros-pintores-reformas', 'Paintbrush', 'Construção, assentamento de pisos, porcelanato e pintura geral.', 6),
('scat_limpeza', 'Diaristas, Faxina & Pós-Obra', 'diaristas-faxina', 'Sparkles', 'Profissionais de limpeza residencial, comercial e pós-obra.', 7);

INSERT OR IGNORE INTO promotional_banners (id, title, subtitle, image_url, link_url, target_type, position, is_active) VALUES
('banner_1', 'Compre no Comércio de Canaã dos Carajás com Entrega Rápida', 'Materiais de construção, supermercado, eletrônicos e farmácia na sua porta.', 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=1400&h=500&fit=crop&q=80', '/lojas', 'store', 1, 1),
('banner_2', 'Precisa de Ótica, Climatização, Eletricista ou Limpeza?', 'Conecte-se com os melhores profissionais e clínicas verificadas de Canaã.', 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?w=1400&h=500&fit=crop&q=80', '/servicos', 'service', 2, 1),
('banner_3', 'Seja um Parceiro Shop da Cidade!', 'Cadastre sua loja ou ofereça seus serviços profissionais para milhares de moradores.', 'https://images.unsplash.com/photo-1556742049-0a67e557224f?w=1400&h=500&fit=crop&q=80', '/cadastro-parceiro', 'join', 3, 1);

PRAGMA foreign_keys = ON;
