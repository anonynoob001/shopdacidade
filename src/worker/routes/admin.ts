// Shop da Cidade - Central Admin Panel Routes (2FA-Protected, Read-Only SQL Console, CSV Sanitized)
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { getAsaasConfig } from '../services/asaas';
import {
  decryptSecret,
  encryptSecret,
  hasMasterSecretKeyConfigured,
  isMaskedPlaceholder,
  maskSecret,
  SENSITIVE_SETTING_KEYS
} from '../services/secrets';
import { sanitizeCsvCell, sanitizeLinkUrl, validateSafeExternalImageUrl } from '../utils/security';

export async function handleAdminRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, body, user, mediaBucket } = req;

  if (!path.startsWith('/api/admin')) {
    return null;
  }

  // Authorization + Mandatory 2FA check for Admin & Superadmin
  const staffCheck = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
  if (!staffCheck.ok) {
    if (!user || (user.role !== 'admin' && user.role !== 'superadmin')) {
      return { status: 403, data: { error: 'Acesso restrito ao Painel Central da Administração.' } };
    }
    return staffCheck.response;
  }

  // GET /api/admin/metrics
  if (method === 'GET' && path === '/api/admin/metrics') {
    const [counts, orderStats, storesCount, providersCount, couriersCount] = await Promise.all([
      db
        .prepare(`
          SELECT 
            (SELECT COUNT(*) FROM users) as total_users,
            (SELECT COUNT(*) FROM stores WHERE status = 'active') as active_stores,
            (SELECT COUNT(*) FROM service_providers WHERE is_approved = 1) as active_providers,
            (SELECT COUNT(*) FROM couriers WHERE is_approved = 1) as active_couriers,
            (SELECT COUNT(*) FROM quote_requests) as total_quotes,
            (SELECT COUNT(*) FROM service_schedules) as total_schedules
        `)
        .first<any>(),
      db
        .prepare(`
          SELECT 
            COUNT(*) as total_orders,
            COALESCE(SUM(total_amount), 0) as gmv,
            COALESCE(SUM(total_delivery_fee), 0) as total_delivery_fees
          FROM orders
          WHERE payment_status = 'confirmed'
        `)
        .first<any>(),
      db.prepare("SELECT COUNT(*) as count FROM stores WHERE status = 'pending'").first<{ count: number }>(),
      db.prepare('SELECT COUNT(*) as count FROM service_providers WHERE is_approved = 0').first<{ count: number }>(),
      db.prepare('SELECT COUNT(*) as count FROM couriers WHERE is_approved = 0').first<{ count: number }>()
    ]);

    const commissions = await db
      .prepare(`
        SELECT COALESCE(SUM(commission_amount), 0) as total_commission
        FROM sub_orders
        WHERE status != 'cancelled'
      `)
      .first<{ total_commission: number }>();

    return {
      status: 200,
      data: {
        metrics: {
          totalUsers: counts?.total_users || 0,
          activeStores: counts?.active_stores || 0,
          activeProviders: counts?.active_providers || 0,
          activeCouriers: counts?.active_couriers || 0,
          totalQuotes: counts?.total_quotes || 0,
          totalSchedules: counts?.total_schedules || 0,
          totalOrders: orderStats?.total_orders || 0,
          gmv: orderStats?.gmv || 0,
          totalCommissionEarned: commissions?.total_commission || 0,
          pendingStoreApprovals: storesCount?.count || 0,
          pendingProviderApprovals: providersCount?.count || 0,
          pendingCourierApprovals: couriersCount?.count || 0
        }
      }
    };
  }

  // GET /api/admin/users
  if (method === 'GET' && path === '/api/admin/users') {
    const { results } = await db
      .prepare('SELECT id, name, email, phone, cpf_cnpj, role, is_active, two_factor_enabled, terms_accepted_at, created_at FROM users ORDER BY created_at DESC LIMIT 100')
      .all();
    return { status: 200, data: { users: results } };
  }

  // PATCH /api/admin/users/:id
  const userMatch = path.match(/^\/api\/admin\/users\/([a-zA-Z0-9_-]+)$/);
  if (method === 'PATCH' && userMatch) {
    const targetUserId = userMatch[1];
    const { role, is_active } = body || {};

    const targetUser = await db.prepare('SELECT id, role FROM users WHERE id = ?').bind(targetUserId).first<any>();
    if (!targetUser) {
      return { status: 404, data: { error: 'Usuário não encontrado.' } };
    }

    const allowedRoles = ['cliente', 'lojista', 'prestador', 'admin', 'superadmin'];
    if (role !== undefined && !allowedRoles.includes(role)) {
      return { status: 400, data: { error: 'Perfil de usuário inválido.' } };
    }

    if (user!.role !== 'superadmin' && (role === 'superadmin' || targetUser.role === 'superadmin')) {
      return { status: 403, data: { error: 'Apenas um Super Admin pode gerenciar contas Super Admin.' } };
    }

    if (targetUserId === user!.id && is_active !== undefined && !is_active) {
      return { status: 400, data: { error: 'Você não pode desativar a própria conta logada.' } };
    }

    await db
      .prepare(`
        UPDATE users SET
          role = COALESCE(?, role),
          is_active = COALESCE(?, is_active),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(role || null, is_active !== undefined ? (is_active ? 1 : 0) : null, targetUserId)
      .run();

    await db
      .prepare(`
        INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
        VALUES (?, ?, ?, 'UPDATE_USER', 'user', ?, ?)
      `)
      .bind('log_' + crypto.randomUUID().slice(0, 8), user!.id, user!.name, targetUserId, JSON.stringify({ role, is_active }))
      .run();

    return { status: 200, data: { success: true } };
  }

  // POST /api/admin/users/:id/reset-code
  const resetCodeMatch = path.match(/^\/api\/admin\/users\/([a-zA-Z0-9_-]+)\/reset-code$/);
  if (method === 'POST' && resetCodeMatch) {
    const targetUserId = resetCodeMatch[1];
    const targetUser = await db.prepare('SELECT id, name, email FROM users WHERE id = ?').bind(targetUserId).first<any>();
    if (!targetUser) {
      return { status: 404, data: { error: 'Usuário não encontrado.' } };
    }

    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const code = String(100000 + (bytes[0] % 900000));
    const resetId = 'rst_' + crypto.randomUUID().slice(0, 10);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    await db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').bind(targetUser.id).run();
    await db
      .prepare(`
        INSERT INTO password_resets (id, user_id, email, code, expires_at, used)
        VALUES (?, ?, ?, ?, ?, 0)
      `)
      .bind(resetId, targetUser.id, targetUser.email, code, expiresAt)
      .run();

    await db
      .prepare(`
        INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
        VALUES (?, ?, ?, 'ADMIN_RESET_CODE', 'user', ?, ?)
      `)
      .bind('log_' + crypto.randomUUID().slice(0, 8), user!.id, user!.name, targetUser.id, JSON.stringify({ targetEmail: targetUser.email }))
      .run();

    return {
      status: 200,
      data: {
        success: true,
        email: targetUser.email,
        code,
        expires_minutes: 15
      }
    };
  }

  // GET /api/admin/stores
  if (method === 'GET' && path === '/api/admin/stores') {
    const { results } = await db
      .prepare(`
        SELECT s.*, u.name as owner_name, u.email as owner_email,
               (SELECT COUNT(*) FROM products p WHERE p.store_id = s.id) as total_products
        FROM stores s
        JOIN users u ON u.id = s.user_id
        ORDER BY s.created_at DESC
      `)
      .all();
    return { status: 200, data: { stores: results } };
  }

  // PATCH /api/admin/stores/:id
  const storeAdminMatch = path.match(/^\/api\/admin\/stores\/([a-zA-Z0-9_-]+)$/);
  if (method === 'PATCH' && storeAdminMatch) {
    const storeId = storeAdminMatch[1];
    const { status, is_featured, commission_rate_override, category } = body || {};

    await db
      .prepare(`
        UPDATE stores SET
          status = COALESCE(?, status),
          is_featured = COALESCE(?, is_featured),
          commission_rate_override = ?,
          category = COALESCE(?, category),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(
        status || null,
        is_featured !== undefined ? (is_featured ? 1 : 0) : null,
        commission_rate_override !== undefined ? Number(commission_rate_override) : null,
        category || null,
        storeId
      )
      .run();

    return { status: 200, data: { success: true } };
  }

  // GET /api/admin/providers
  if (method === 'GET' && path === '/api/admin/providers') {
    const { results } = await db
      .prepare(`
        SELECT sp.*, u.name as owner_name, u.email as owner_email, sc.name as category_name
        FROM service_providers sp
        JOIN users u ON u.id = sp.user_id
        LEFT JOIN service_categories sc ON sc.id = sp.category_id
        ORDER BY sp.created_at DESC
      `)
      .all();
    return { status: 200, data: { providers: results } };
  }

  // PATCH /api/admin/providers/:id
  const providerAdminMatch = path.match(/^\/api\/admin\/providers\/([a-zA-Z0-9_-]+)$/);
  if (method === 'PATCH' && providerAdminMatch) {
    const providerId = providerAdminMatch[1];
    const { is_approved, is_featured } = body || {};

    await db
      .prepare(`
        UPDATE service_providers SET
          is_approved = COALESCE(?, is_approved),
          is_featured = COALESCE(?, is_featured),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(is_approved !== undefined ? (is_approved ? 1 : 0) : null, is_featured !== undefined ? (is_featured ? 1 : 0) : null, providerId)
      .run();

    return { status: 200, data: { success: true } };
  }

  // GET /api/admin/settings
  if (method === 'GET' && path === '/api/admin/settings') {
    const { results } = await db.prepare('SELECT key, value FROM platform_settings').all();
    const settings: Record<string, string> = {};
    for (const row of results as any[]) {
      if (SENSITIVE_SETTING_KEYS.has(row.key)) {
        const plain = await decryptSecret(row.value);
        settings[row.key] = '';
        settings[`${row.key}_configured`] = plain ? '1' : '0';
        settings[`${row.key}_masked`] = plain ? maskSecret(plain) : '';
      } else {
        settings[row.key] = row.value;
      }
    }
    return { status: 200, data: { settings } };
  }

  // POST /api/admin/settings
  if (method === 'POST' && path === '/api/admin/settings') {
    const settingsMap = body || {};

    for (const [key, rawValue] of Object.entries(settingsMap)) {
      if (key.endsWith('_configured') || key.endsWith('_masked')) continue;
      if (SENSITIVE_SETTING_KEYS.has(key)) {
        const trimmed = String(rawValue ?? '').trim();
        if (trimmed && !isMaskedPlaceholder(trimmed) && !hasMasterSecretKeyConfigured()) {
          return {
            status: 400,
            data: {
              error:
                'Chave mestra de criptografia (SECRETS_ENCRYPTION_KEY) não configurada no servidor. Configure SECRETS_ENCRYPTION_KEY nas variáveis de ambiente da Cloudflare Pages antes de salvar chaves secretas.'
            }
          };
        }
      }
    }

    try {
      for (const [key, rawValue] of Object.entries(settingsMap)) {
        if (key.endsWith('_configured') || key.endsWith('_masked')) continue;
        const strVal = String(rawValue ?? '');

        if (SENSITIVE_SETTING_KEYS.has(key)) {
          const trimmed = strVal.trim();
          if (!trimmed || isMaskedPlaceholder(trimmed)) {
            continue;
          }
          const encrypted = await encryptSecret(trimmed);
          await db
            .prepare(`
              INSERT OR REPLACE INTO platform_settings (key, value, updated_at)
              VALUES (?, ?, CURRENT_TIMESTAMP)
            `)
            .bind(key, encrypted)
            .run();
          continue;
        }

        if (key === 'site_logo_url' && strVal.trim()) {
          const checkImg = validateSafeExternalImageUrl(strVal.trim());
          if (!checkImg.valid && !strVal.trim().startsWith('data:image/')) {
            return { status: 400, data: { error: checkImg.error || 'URL do logotipo inválida.' } };
          }
        }

        await db
          .prepare(`
            INSERT OR REPLACE INTO platform_settings (key, value, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
          `)
          .bind(key, strVal)
          .run();
      }

      await db
        .prepare(`
          INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
          VALUES (?, ?, ?, 'UPDATE_SETTINGS', 'platform_settings', 'global', ?)
        `)
        .bind('log_' + crypto.randomUUID().slice(0, 8), user!.id, user!.name, JSON.stringify({ updatedKeys: Object.keys(settingsMap) }))
        .run();

      return { status: 200, data: { success: true } };
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('SECRETS_ENCRYPTION_KEY')) {
        return { status: 400, data: { error: msg } };
      }
      console.error('[Admin Settings] Error saving platform_settings:', err);
      return { status: 500, data: { error: 'Erro ao gravar configurações no banco de dados.' } };
    }
  }

  // GET /api/admin/banners
  if (method === 'GET' && path === '/api/admin/banners') {
    const { results } = await db.prepare('SELECT * FROM promotional_banners ORDER BY position ASC').all();
    return { status: 200, data: { banners: results } };
  }

  // POST /api/admin/banners
  if (method === 'POST' && path === '/api/admin/banners') {
    const { title, subtitle, image_url, link_url, target_type = 'store', position = 1 } = body || {};
    if (!title || !image_url) {
      return { status: 400, data: { error: 'Título e URL da imagem são obrigatórios.' } };
    }
    const imgCheck = validateSafeExternalImageUrl(image_url);
    if (!imgCheck.valid) {
      return { status: 400, data: { error: imgCheck.error || 'URL da imagem inválida.' } };
    }
    const cleanLink = link_url ? sanitizeLinkUrl(link_url) : null;
    if (link_url && !cleanLink) {
      return { status: 400, data: { error: 'Link de destino inválido. Use caminho interno (/...) ou HTTPS válido.' } };
    }

    const bannerId = 'banner_' + crypto.randomUUID().slice(0, 8);
    await db
      .prepare(`
        INSERT INTO promotional_banners (id, title, subtitle, image_url, link_url, target_type, position, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
      `)
      .bind(bannerId, String(title).trim(), subtitle || null, imgCheck.url!, cleanLink, target_type, Number(position))
      .run();

    return { status: 201, data: { success: true, id: bannerId } };
  }

  // DELETE /api/admin/banners/:id
  const bannerDelMatch = path.match(/^\/api\/admin\/banners\/([a-zA-Z0-9_-]+)$/);
  if (method === 'DELETE' && bannerDelMatch) {
    const bannerId = bannerDelMatch[1];
    await db.prepare('DELETE FROM promotional_banners WHERE id = ?').bind(bannerId).run();
    return { status: 200, data: { success: true } };
  }

  // GET /api/admin/audit-logs
  if (method === 'GET' && path === '/api/admin/audit-logs') {
    const { results } = await db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50').all();
    return { status: 200, data: { logs: results } };
  }

  // GET /api/admin/export-csv (Formula-injection-safe CSV export)
  if (method === 'GET' && path === '/api/admin/export-csv') {
    const { results: orders } = await db
      .prepare(`
        SELECT o.order_code, o.customer_name, o.customer_email, o.customer_phone,
               o.payment_method, o.payment_status, o.total_amount, o.total_delivery_fee,
               o.created_at
        FROM orders o
        ORDER BY o.created_at DESC
      `)
      .all();

    let csv = 'Código;Cliente;Email;Telefone;Pagamento;Status;Valor_Total;Taxa_Entrega;Data\n';
    for (const ord of orders as any[]) {
      csv += [
        sanitizeCsvCell(ord.order_code),
        sanitizeCsvCell(ord.customer_name),
        sanitizeCsvCell(ord.customer_email),
        sanitizeCsvCell(ord.customer_phone),
        sanitizeCsvCell(ord.payment_method),
        sanitizeCsvCell(ord.payment_status),
        sanitizeCsvCell(ord.total_amount),
        sanitizeCsvCell(ord.total_delivery_fee),
        sanitizeCsvCell(ord.created_at)
      ].join(';') + '\n';
    }

    return {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="pedidos_shop_da_cidade.csv"'
      },
      data: csv
    };
  }

  // GET /api/admin/database/stats
  if (method === 'GET' && path === '/api/admin/database/stats') {
    try {
      const knownTables = [
        'users',
        'stores',
        'products',
        'product_categories',
        'service_providers',
        'orders',
        'sub_orders',
        'order_items',
        'quote_requests',
        'service_schedules',
        'subscription_plans',
        'promotional_banners',
        'platform_settings',
        'audit_logs',
        'notifications'
      ];

      const tables: { name: string; count: number }[] = [];
      let totalRecords = 0;

      for (const t of knownTables) {
        try {
          const res = await db.prepare(`SELECT COUNT(*) as count FROM ${t}`).first<{ count: number }>();
          const count = res?.count || 0;
          tables.push({ name: t, count });
          totalRecords += count;
        } catch {}
      }

      return {
        status: 200,
        data: {
          success: true,
          engine: 'Cloudflare D1 (SQLite Engine)',
          databaseName: 'shop_cidade_db',
          d1Binding: 'DB',
          totalRecords,
          tables
        }
      };
    } catch {
      return { status: 500, data: { error: 'Falha ao inspecionar o banco de dados.' } };
    }
  }

  // POST /api/admin/database/query (Strictly Superadmin + Read-Only single SELECT/PRAGMA/EXPLAIN)
  if (method === 'POST' && path === '/api/admin/database/query') {
    if (user!.role !== 'superadmin') {
      return { status: 403, data: { error: 'Apenas o Super Admin pode consultar o console SQL.' } };
    }

    const { query: sqlQuery } = body || {};
    if (!sqlQuery || typeof sqlQuery !== 'string' || !sqlQuery.trim()) {
      return { status: 400, data: { error: 'Comando SQL não informado.' } };
    }

    // Strip trailing semicolon only; reject multi-statements or non-read-only commands
    const trimmed = sqlQuery.trim().replace(/;+$/, '').trim();
    if (trimmed.includes(';')) {
      return { status: 403, data: { error: 'Múltiplas instruções SQL são bloqueadas por segurança.' } };
    }

    const isReadOnly = /^(SELECT|PRAGMA|EXPLAIN)\b/i.test(trimmed);
    const hasMutatingKeywords = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX)\b/i.test(trimmed);
    if (!isReadOnly || hasMutatingKeywords) {
      return {
        status: 403,
        data: { error: 'Console SQL restrito ao modo somente leitura (SELECT, PRAGMA ou EXPLAIN).' }
      };
    }

    const startTime = performance.now();
    try {
      let safeQuery = trimmed;
      if (/^SELECT\b/i.test(trimmed) && !/LIMIT\s+\d+/i.test(trimmed)) {
        safeQuery += ' LIMIT 100';
      }

      const { results } = await db.prepare(safeQuery).all();
      const latencyMs = Math.round(performance.now() - startTime);
      const rows = (results as any[]) || [];
      const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

      return {
        status: 200,
        data: {
          success: true,
          columns,
          rows,
          rowCount: rows.length,
          latencyMs
        }
      };
    } catch (err: any) {
      const latencyMs = Math.round(performance.now() - startTime);
      return {
        status: 400,
        data: {
          success: false,
          error: err.message || 'Erro na execução da consulta SQL.',
          latencyMs
        }
      };
    }
  }

  // GET /api/admin/launch-readiness
  if (method === 'GET' && path === '/api/admin/launch-readiness') {
    const [asaasConfig, settingsRows, countsRow] = await Promise.all([
      getAsaasConfig(db),
      db.prepare('SELECT key, value FROM platform_settings').all<any>(),
      db
        .prepare(`
          SELECT
            (SELECT COUNT(*) FROM stores WHERE id IN ('store_construcao','store_mercado','store_tech','store_moda','store_casa','store_farmacia')) as demo_stores,
            (SELECT COUNT(*) FROM stores WHERE id NOT IN ('store_construcao','store_mercado','store_tech','store_moda','store_casa','store_farmacia')) as real_stores,
            (SELECT COUNT(*) FROM service_providers WHERE id IN ('prov_otica_visao','prov_climatizacao','prov_eletrica')) as demo_providers,
            (SELECT COUNT(*) FROM service_providers WHERE id NOT IN ('prov_otica_visao','prov_climatizacao','prov_eletrica')) as real_providers,
            (SELECT COUNT(*) FROM stores WHERE status = 'active' AND (asaas_wallet_id IS NULL OR TRIM(asaas_wallet_id) = '')) as stores_without_wallet,
            (SELECT COUNT(*) FROM orders) as total_orders,
            (SELECT COUNT(*) FROM users WHERE id IN ('usr_cliente','usr_lojista','usr_prestador','usr_entregador')) as demo_users,
            (SELECT COUNT(*) FROM users WHERE role IN ('admin', 'superadmin', 'lojista', 'prestador') AND is_active = 1 AND COALESCE(two_factor_enabled, 0) = 0) as staff_without_2fa
        `)
        .first<any>()
    ]);

    const sMap: Record<string, string> = {};
    for (const r of settingsRows.results || []) {
      sMap[r.key] = r.value;
    }

    const hasSecretsKey = hasMasterSecretKeyConfigured();
    const hasLegalInfo = Boolean(
      sMap.legal_company_name?.trim() && sMap.legal_cnpj?.trim() && sMap.dpo_email?.trim() && sMap.legal_effective_date?.trim()
    );

    const checks = [
      {
        id: 'master_encryption',
        label: 'Chave mestra de criptografia do servidor configurada',
        ok: hasSecretsKey,
        critical: true,
        detail: hasSecretsKey
          ? 'Criptografia AES-256-GCM ativa para proteger credenciais no banco'
          : 'Configure a variável secreta de criptografia no painel de ambiente do servidor'
      },
      {
        id: 'staff_2fa_enabled',
        label: 'Autenticação em duas etapas (2FA) ativa para administradores e parceiros',
        ok: Number(countsRow?.staff_without_2fa || 0) === 0,
        critical: true,
        detail:
          Number(countsRow?.staff_without_2fa || 0) === 0
            ? 'Todos os painéis administrativos e parceiros estão protegidos por 2FA'
            : `${countsRow.staff_without_2fa} conta(s) administrativa(s) ou parceira(s) ainda sem 2FA ativo`
      },
      {
        id: 'legal_dpo_fields',
        label: 'Dados jurídicos (Razão Social, CNPJ, DPO/Encarregado e Vigência) preenchidos',
        ok: hasLegalInfo,
        critical: true,
        detail: hasLegalInfo
          ? `${sMap.legal_company_name} • CNPJ ${sMap.legal_cnpj}`
          : 'Preencha Razão Social, CNPJ, DPO e data de vigência na aba Institucional & LGPD'
      },
      {
        id: 'asaas_key',
        label: 'Chave de API Asaas configurada (criptografada no servidor)',
        ok: Boolean(asaasConfig.apiKey && asaasConfig.apiKey.length > 10),
        critical: true,
        detail: asaasConfig.apiKey
          ? asaasConfig.usingEnvKey
            ? 'Via variável de ambiente segura'
            : 'Salva criptografada em AES-256-GCM'
          : 'Pendente na aba Pagamentos Asaas'
      },
      {
        id: 'asaas_prod',
        label: 'Gateway Asaas em ambiente de Produção',
        ok: asaasConfig.environment === 'production',
        critical: false,
        detail: `Ambiente atual: ${asaasConfig.environment === 'production' ? 'Produção (real)' : 'Sandbox (testes)'}`
      },
      {
        id: 'asaas_webhook',
        label: 'Webhook Token do Asaas configurado (confirmação automática de PIX)',
        ok: Boolean(asaasConfig.webhookToken && asaasConfig.webhookToken.length > 3),
        critical: true,
        detail: asaasConfig.webhookToken ? 'Token ativo para /api/payments/webhook' : 'Configure o Token de Webhook na aba Asaas'
      },
      {
        id: 'r2_storage',
        label: 'Armazenamento de imagens em nuvem configurado',
        ok: Boolean(mediaBucket),
        critical: false,
        detail: mediaBucket ? 'Bucket de mídia ativo para fotos de lojas e produtos' : 'Usando modo local/otimizado — vincule o bucket R2 na Cloudflare'
      },
      {
        id: 'contact_info',
        label: 'WhatsApp e E-mail oficiais da plataforma preenchidos',
        ok: Boolean(sMap.official_whatsapp && sMap.official_email),
        critical: false,
        detail: `${sMap.official_whatsapp || 'Sem WhatsApp'} • ${sMap.official_email || 'Sem e-mail'}`
      },
      {
        id: 'demo_clean',
        label: 'Dados de demonstração limpos',
        ok: Number(countsRow?.demo_stores || 0) === 0 && Number(countsRow?.demo_providers || 0) === 0,
        critical: false,
        detail:
          Number(countsRow?.demo_stores || 0) > 0
            ? `${countsRow.demo_stores} lojas demo e ${countsRow.demo_providers} prestadores demo ainda ativos`
            : 'Catálogo limpo apenas com parceiros reais'
      },
      {
        id: 'partner_wallets',
        label: 'Lojas ativas com Wallet ID Asaas para Split automático',
        ok: Number(countsRow?.stores_without_wallet || 0) === 0,
        critical: false,
        detail:
          Number(countsRow?.stores_without_wallet || 0) > 0
            ? `${countsRow.stores_without_wallet} loja(s) ainda sem Wallet ID configurada`
            : 'Todas as lojas ativas estão prontas para Split automático'
      }
    ];

    return {
      status: 200,
      data: {
        checks,
        summary: {
          demoStores: Number(countsRow?.demo_stores || 0),
          realStores: Number(countsRow?.real_stores || 0),
          demoProviders: Number(countsRow?.demo_providers || 0),
          realProviders: Number(countsRow?.real_providers || 0),
          demoUsers: Number(countsRow?.demo_users || 0),
          totalOrders: Number(countsRow?.total_orders || 0),
          storesWithoutWallet: Number(countsRow?.stores_without_wallet || 0)
        }
      }
    };
  }

  // POST /api/admin/reset-demo-data
  if (method === 'POST' && path === '/api/admin/reset-demo-data') {
    if (user!.role !== 'superadmin') {
      return { status: 403, data: { error: 'Apenas o Super Admin pode limpar os dados de demonstração.' } };
    }

    const { confirmPhrase } = body || {};
    if (confirmPhrase !== 'LIMPAR DADOS DEMO') {
      return { status: 400, data: { error: 'Digite exatamente "LIMPAR DADOS DEMO" para confirmar.' } };
    }

    const demoStoreIds = ['store_construcao', 'store_mercado', 'store_tech', 'store_moda', 'store_casa', 'store_farmacia'];
    const demoProviderIds = ['prov_otica_visao', 'prov_climatizacao', 'prov_eletrica'];
    const demoUserIds = ['usr_cliente', 'usr_lojista', 'usr_prestador', 'usr_entregador'];

    try {
      await db.prepare(`DELETE FROM deliveries WHERE sub_order_id IN (SELECT id FROM sub_orders WHERE store_id IN (${demoStoreIds.map(() => '?').join(',')}))`).bind(...demoStoreIds).run().catch(() => {});
      await db.prepare(`DELETE FROM order_items WHERE sub_order_id IN (SELECT id FROM sub_orders WHERE store_id IN (${demoStoreIds.map(() => '?').join(',')}))`).bind(...demoStoreIds).run().catch(() => {});
      await db.prepare(`DELETE FROM sub_orders WHERE store_id IN (${demoStoreIds.map(() => '?').join(',')})`).bind(...demoStoreIds).run().catch(() => {});
      await db.prepare(`DELETE FROM orders WHERE user_id IN (${demoUserIds.map(() => '?').join(',')}) OR id NOT IN (SELECT DISTINCT order_id FROM sub_orders)`).bind(...demoUserIds).run().catch(() => {});

      await db.prepare(`DELETE FROM products WHERE store_id IN (${demoStoreIds.map(() => '?').join(',')})`).bind(...demoStoreIds).run();
      await db.prepare(`DELETE FROM stores WHERE id IN (${demoStoreIds.map(() => '?').join(',')})`).bind(...demoStoreIds).run();

      await db.prepare(`DELETE FROM quote_proposals WHERE provider_id IN (${demoProviderIds.map(() => '?').join(',')})`).bind(...demoProviderIds).run().catch(() => {});
      await db.prepare(`DELETE FROM quote_requests WHERE provider_id IN (${demoProviderIds.map(() => '?').join(',')})`).bind(...demoProviderIds).run().catch(() => {});
      await db.prepare(`DELETE FROM service_schedules WHERE provider_id IN (${demoProviderIds.map(() => '?').join(',')})`).bind(...demoProviderIds).run().catch(() => {});
      await db.prepare(`DELETE FROM service_providers WHERE id IN (${demoProviderIds.map(() => '?').join(',')})`).bind(...demoProviderIds).run();

      await db.prepare("DELETE FROM couriers WHERE id = 'courier_carlos'").run().catch(() => {});
      await db.prepare(`DELETE FROM users WHERE id IN (${demoUserIds.map(() => '?').join(',')})`).bind(...demoUserIds).run();
      await db.prepare("INSERT OR REPLACE INTO platform_settings (key, value, updated_at) VALUES ('demo_mode_enabled', '0', CURRENT_TIMESTAMP)").run();

      await db
        .prepare(`
          INSERT INTO audit_logs (id, user_id, user_name, action, entity_type, entity_id, details_json)
          VALUES (?, ?, ?, 'RESET_DEMO_DATA', 'platform', 'demo_cleanup', ?)
        `)
        .bind('log_' + crypto.randomUUID().slice(0, 8), user!.id, user!.name, JSON.stringify({ clearedAt: new Date().toISOString() }))
        .run();

      return {
        status: 200,
        data: {
          success: true,
          message: 'Dados de demonstração removidos com segurança! Categorias, planos, configurações e contas reais foram preservados.'
        }
      };
    } catch (err: any) {
      return { status: 500, data: { error: err?.message || 'Falha ao limpar dados de demonstração.' } };
    }
  }

  return null;
}
