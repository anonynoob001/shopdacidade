// Shop da Cidade - Service Providers Platform, Quotes & Scheduling (Allowlisted Public + 2FA-Enforced Provider Panel)
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { checkEndpointRateLimit, extractClientIp } from '../utils/httpSecurity';
import {
  formatPhoneBR,
  isValidCpfOrCnpj,
  isValidPhoneBR,
  normalizeDigits,
  slugifyText,
  validateSafeExternalImageUrl
} from '../utils/security';

export async function handleServicesRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, query, body, user, headers } = req;
  const ip = req.clientIp || extractClientIp(headers || {});

  // GET /api/services/providers (Public directory — strict allowlist & pagination)
  if (method === 'GET' && path === '/api/services/providers') {
    const rl = await checkEndpointRateLimit(db, 'pub_providers', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições.' } };
    }

    const category = query?.category;
    const search = query?.search;
    const neighborhood = query?.neighborhood;
    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(48, Math.max(1, Number(query?.limit) || 24));
    const offset = (page - 1) * limit;

    let whereSql = ` WHERE sp.is_approved = 1`;
    const params: any[] = [];

    if (category) {
      whereSql += ' AND (sc.slug = ? OR sp.category_id = ?)';
      params.push(category, category);
    }
    if (search) {
      whereSql += ' AND (sp.business_name LIKE ? OR sp.specialty LIKE ? OR sp.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (neighborhood) {
      whereSql += ' AND (sp.neighborhoods_json LIKE ?)';
      params.push(`%${neighborhood}%`);
    }

    const countRow = await db
      .prepare(`
        SELECT COUNT(*) as total
        FROM service_providers sp
        JOIN service_categories sc ON sc.id = sp.category_id
        ${whereSql}
      `)
      .bind(...params)
      .first<{ total: number }>();

    const sql = `
      SELECT sp.id, sp.business_name, sp.slug, sp.photo_url, sp.category_id, sp.specialty,
             sp.description, sp.neighborhoods_json, sp.starting_price, sp.availability_status,
             sp.is_featured, sp.portfolio_json, sp.rating_average, sp.total_reviews,
             sc.name as category_name, sc.slug as category_slug,
             CASE WHEN COALESCE(sp.whatsapp, sp.phone) IS NOT NULL AND TRIM(COALESCE(sp.whatsapp, sp.phone)) != '' THEN 1 ELSE 0 END as has_contact
      FROM service_providers sp
      JOIN service_categories sc ON sc.id = sp.category_id
      ${whereSql}
      ORDER BY sp.is_featured DESC, sp.rating_average DESC, sp.business_name ASC
      LIMIT ? OFFSET ?
    `;
    const { results } = await db.prepare(sql).bind(...params, limit, offset).all();
    const total = Number(countRow?.total || 0);

    return {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=60' },
      data: {
        providers: results,
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    };
  }

  // GET /api/services/providers/:slug (Public profile — strips wallet/user_id; gates phone/WhatsApp unless logged in)
  const providerSlugMatch = path.match(/^\/api\/services\/providers\/([a-zA-Z0-9_-]+)$/);
  if (method === 'GET' && providerSlugMatch) {
    const rl = await checkEndpointRateLimit(db, 'pub_provider_detail', ip, 120, 60);
    if (!rl.allowed) {
      return { status: 429, data: { error: 'Muitas requisições.' } };
    }

    const slug = providerSlugMatch[1];
    const provider = await db
      .prepare(`
        SELECT sp.id, sp.business_name, sp.slug, sp.photo_url, sp.category_id, sp.specialty,
               sp.description, sp.phone, sp.whatsapp, sp.neighborhoods_json, sp.starting_price,
               sp.availability_status, sp.is_featured, sp.portfolio_json, sp.rating_average, sp.total_reviews,
               sc.name as category_name, sc.slug as category_slug
        FROM service_providers sp
        JOIN service_categories sc ON sc.id = sp.category_id
        WHERE sp.slug = ? AND sp.is_approved = 1
      `)
      .bind(slug)
      .first<any>();

    if (!provider) {
      return { status: 404, data: { error: 'Prestador de serviços não encontrado.' } };
    }

    const hasContact = Boolean(provider.phone || provider.whatsapp);
    if (user) {
      provider.phone = provider.phone ? formatPhoneBR(provider.phone) : undefined;
      provider.whatsapp = provider.whatsapp ? formatPhoneBR(provider.whatsapp) : undefined;
    } else {
      delete provider.phone;
      delete provider.whatsapp;
    }
    provider.has_contact = hasContact;
    provider.contact_requires_login = !user && hasContact;

    const reviews = await db
      .prepare(`
        SELECT r.id, r.rating, r.comment, r.is_verified, r.created_at, u.name as user_name
        FROM reviews r
        LEFT JOIN users u ON u.id = r.user_id
        WHERE r.target_type = 'provider' AND r.target_id = ? AND r.is_published = 1
        ORDER BY r.created_at DESC
        LIMIT 10
      `)
      .bind(provider.id)
      .all();

    return {
      status: 200,
      headers: { 'Cache-Control': user ? 'private, max-age=30' : 'public, max-age=60' },
      data: {
        provider,
        reviews: reviews.results
      }
    };
  }

  // ==================== QUOTE REQUESTS (ORÇAMENTOS) ====================

  // POST /api/services/quotes (Client submits budget request)
  if (method === 'POST' && path === '/api/services/quotes') {
    if (!user) return { status: 401, data: { error: 'Faça login para solicitar um orçamento.' } };

    const { provider_id, service_title, description, neighborhood, preferred_date, urgency = 'media', photos } = body || {};
    if (!provider_id || !service_title || !description || !neighborhood) {
      return { status: 400, data: { error: 'Prestador, título do serviço, descrição e bairro são obrigatórios.' } };
    }

    const prov = await db.prepare('SELECT id, user_id, business_name FROM service_providers WHERE id = ? AND is_approved = 1').bind(provider_id).first<any>();
    if (!prov) {
      return { status: 404, data: { error: 'Prestador não encontrado ou inativo.' } };
    }

    const safePhotos: string[] = [];
    if (Array.isArray(photos)) {
      for (const p of photos.slice(0, 5)) {
        const check = validateSafeExternalImageUrl(String(p || ''));
        if (!check.valid) {
          return { status: 400, data: { error: check.error || 'Foto anexada inválida.' } };
        }
        safePhotos.push(check.url!);
      }
    }

    const quoteId = 'quote_' + crypto.randomUUID().slice(0, 10);
    const quoteCode = 'ORC-' + Math.floor(1000 + Math.random() * 9000);

    await db
      .prepare(`
        INSERT INTO quote_requests (
          id, quote_code, user_id, provider_id, service_title, description,
          neighborhood, preferred_date, urgency, photos_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `)
      .bind(
        quoteId,
        quoteCode,
        user.id,
        provider_id,
        String(service_title).trim(),
        String(description).trim(),
        neighborhood,
        preferred_date || null,
        ['baixa', 'media', 'alta', 'urgente'].includes(urgency) ? urgency : 'media',
        JSON.stringify(safePhotos)
      )
      .run();

    await db
      .prepare(`
        INSERT INTO notifications (id, user_id, title, message, link_url)
        VALUES (?, ?, 'Nova Solicitação de Orçamento!', ?, '/painel/prestador')
      `)
      .bind(
        'notif_' + crypto.randomUUID().slice(0, 8),
        prov.user_id,
        `${user.name} solicitou orçamento para "${service_title}" no bairro ${neighborhood}.`
      )
      .run();

    return { status: 201, data: { success: true, quoteCode, quoteId } };
  }

  // GET /api/services/quotes/my-requests (Client's requested quotes)
  if (method === 'GET' && path === '/api/services/quotes/my-requests') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const { results: quotes } = await db
      .prepare(`
        SELECT qr.*, sp.business_name as provider_name, sp.slug as provider_slug,
               sp.phone as provider_phone, sp.whatsapp as provider_whatsapp,
               sp.photo_url as provider_photo
        FROM quote_requests qr
        JOIN service_providers sp ON sp.id = qr.provider_id
        WHERE qr.user_id = ?
        ORDER BY qr.created_at DESC
      `)
      .bind(user.id)
      .all();

    for (const q of quotes as any[]) {
      q.provider_phone = q.provider_phone ? formatPhoneBR(q.provider_phone) : null;
      q.provider_whatsapp = q.provider_whatsapp ? formatPhoneBR(q.provider_whatsapp) : null;
      const proposals = await db.prepare('SELECT * FROM quote_proposals WHERE quote_request_id = ?').bind(q.id).all();
      q.proposals = proposals.results;
    }

    return { status: 200, data: { quotes } };
  }

  // GET /api/services/quotes/provider-inbox (Provider's received quotes — requires 2FA)
  if (method === 'GET' && path === '/api/services/quotes/provider-inbox') {
    const check = requireVerifiedStaff2FA(user, ['prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const provider = await db.prepare('SELECT id FROM service_providers WHERE user_id = ?').bind(user!.id).first<any>();
    if (!provider) return { status: 403, data: { error: 'Perfil de prestador não encontrado.' } };

    const { results: quotes } = await db
      .prepare(`
        SELECT qr.*, u.name as client_name, u.phone as client_phone, u.email as client_email
        FROM quote_requests qr
        JOIN users u ON u.id = qr.user_id
        WHERE qr.provider_id = ?
        ORDER BY qr.created_at DESC
      `)
      .bind(provider.id)
      .all();

    for (const q of quotes as any[]) {
      const proposals = await db.prepare('SELECT * FROM quote_proposals WHERE quote_request_id = ?').bind(q.id).all();
      q.proposals = proposals.results;
    }

    return { status: 200, data: { quotes } };
  }

  // POST /api/services/quotes/:id/proposals (Provider submits formal proposal — requires 2FA)
  const proposalMatch = path.match(/^\/api\/services\/quotes\/([a-zA-Z0-9_-]+)\/proposals$/);
  if (method === 'POST' && proposalMatch) {
    const check = requireVerifiedStaff2FA(user, ['prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const provider = await db.prepare('SELECT id, business_name FROM service_providers WHERE user_id = ?').bind(user!.id).first<any>();
    if (!provider) return { status: 403, data: { error: 'Apenas prestadores podem enviar propostas.' } };

    const quoteId = proposalMatch[1];
    const quoteOwnerCheck = await db
      .prepare('SELECT id, user_id, service_title FROM quote_requests WHERE id = ? AND provider_id = ?')
      .bind(quoteId, provider.id)
      .first<any>();
    if (!quoteOwnerCheck) {
      return { status: 403, data: { error: 'Solicitação de orçamento não encontrada ou não pertence a este prestador.' } };
    }

    const { proposal_text, estimated_price, materials_included, estimated_days, valid_until } = body || {};
    const numPrice = Number(estimated_price);

    if (!proposal_text || Number.isNaN(numPrice) || numPrice <= 0) {
      return { status: 400, data: { error: 'Descrição da proposta e valor estimado positivo são obrigatórios.' } };
    }

    const proposalId = 'prop_' + crypto.randomUUID().slice(0, 10);
    await db
      .prepare(`
        INSERT INTO quote_proposals (
          id, quote_request_id, provider_id, proposal_text, estimated_price,
          materials_included, estimated_days, valid_until, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `)
      .bind(
        proposalId,
        quoteId,
        provider.id,
        String(proposal_text).trim(),
        numPrice,
        materials_included ? 1 : 0,
        Math.max(1, Number(estimated_days) || 1),
        valid_until || null
      )
      .run();

    await db.prepare("UPDATE quote_requests SET status = 'answered', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(quoteId).run();

    await db
      .prepare(`
        INSERT INTO notifications (id, user_id, title, message, link_url)
        VALUES (?, ?, 'Proposta de Orçamento Recebida!', ?, '/pedidos')
      `)
      .bind(
        'notif_' + crypto.randomUUID().slice(0, 8),
        quoteOwnerCheck.user_id,
        `${provider.business_name} enviou uma proposta de R$ ${numPrice.toFixed(2)} para "${quoteOwnerCheck.service_title}".`
      )
      .run();

    return { status: 201, data: { success: true, proposalId } };
  }

  // POST /api/services/proposals/:id/respond (Client accepts or rejects own proposal)
  const respondProposalMatch = path.match(/^\/api\/services\/proposals\/([a-zA-Z0-9_-]+)\/respond$/);
  if (method === 'POST' && respondProposalMatch) {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const proposalId = respondProposalMatch[1];
    const { action } = body || {};
    if (action !== 'accept' && action !== 'reject') {
      return { status: 400, data: { error: 'Ação inválida.' } };
    }

    const proposal = await db
      .prepare(`
        SELECT p.*, q.user_id as client_id, q.id as quote_id
        FROM quote_proposals p
        JOIN quote_requests q ON q.id = p.quote_request_id
        WHERE p.id = ?
      `)
      .bind(proposalId)
      .first<any>();

    if (!proposal || proposal.client_id !== user.id) {
      return { status: 403, data: { error: 'Acesso negado à proposta.' } };
    }

    const newStatus = action === 'accept' ? 'accepted' : 'rejected';
    await db.prepare('UPDATE quote_proposals SET status = ? WHERE id = ?').bind(newStatus, proposalId).run();
    await db.prepare('UPDATE quote_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(newStatus, proposal.quote_id).run();

    return { status: 200, data: { success: true, status: newStatus } };
  }

  // ==================== SCHEDULING (AGENDAMENTO) ====================

  // POST /api/services/schedules (Client books an appointment)
  if (method === 'POST' && path === '/api/services/schedules') {
    if (!user) return { status: 401, data: { error: 'Faça login para agendar um serviço.' } };

    const { provider_id, service_name, scheduled_date, scheduled_time_slot, client_phone, notes } = body || {};
    if (!provider_id || !service_name || !scheduled_date || !scheduled_time_slot) {
      return { status: 400, data: { error: 'Prestador, serviço, data e horário são obrigatórios.' } };
    }

    const phoneToUse = client_phone || user.phone || '';
    if (!isValidPhoneBR(phoneToUse)) {
      return { status: 400, data: { error: 'Informe um telefone/WhatsApp válido com DDD para agendar.' } };
    }

    const existing = await db
      .prepare(`
        SELECT id FROM service_schedules
        WHERE provider_id = ? AND scheduled_date = ? AND scheduled_time_slot = ? AND status != 'cancelled'
      `)
      .bind(provider_id, scheduled_date, scheduled_time_slot)
      .first();

    if (existing) {
      return { status: 409, data: { error: 'Este horário já foi reservado. Por favor escolha outro horário disponível.' } };
    }

    const scheduleId = 'sched_' + crypto.randomUUID().slice(0, 10);
    await db
      .prepare(`
        INSERT INTO service_schedules (
          id, provider_id, user_id, client_name, client_phone,
          service_name, scheduled_date, scheduled_time_slot, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?)
      `)
      .bind(
        scheduleId,
        provider_id,
        user.id,
        user.name,
        formatPhoneBR(phoneToUse),
        String(service_name).trim(),
        scheduled_date,
        scheduled_time_slot,
        notes || null
      )
      .run();

    return { status: 201, data: { success: true, scheduleId } };
  }

  // GET /api/services/schedules/my-schedules
  if (method === 'GET' && path === '/api/services/schedules/my-schedules') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const provider = await db.prepare('SELECT id FROM service_providers WHERE user_id = ?').bind(user.id).first<any>();

    if (provider && user.role === 'prestador') {
      const check = requireVerifiedStaff2FA(user, ['prestador', 'admin', 'superadmin']);
      if (!check.ok) return check.response;
    }

    let results = [];
    if (provider) {
      const res = await db
        .prepare(`
          SELECT ss.*, sp.business_name as provider_name
          FROM service_schedules ss
          JOIN service_providers sp ON sp.id = ss.provider_id
          WHERE ss.provider_id = ? OR ss.user_id = ?
          ORDER BY ss.scheduled_date DESC, ss.scheduled_time_slot ASC
        `)
        .bind(provider.id, user.id)
        .all();
      results = res.results;
    } else {
      const res = await db
        .prepare(`
          SELECT ss.*, sp.business_name as provider_name, sp.phone as provider_phone
          FROM service_schedules ss
          JOIN service_providers sp ON sp.id = ss.provider_id
          WHERE ss.user_id = ?
          ORDER BY ss.scheduled_date DESC, ss.scheduled_time_slot ASC
        `)
        .bind(user.id)
        .all();
      results = res.results;
    }

    return { status: 200, data: { schedules: results } };
  }

  // PATCH /api/services/schedules/:id/status
  const schedStatusMatch = path.match(/^\/api\/services\/schedules\/([a-zA-Z0-9_-]+)\/status$/);
  if (method === 'PATCH' && schedStatusMatch) {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const scheduleId = schedStatusMatch[1];
    const { status } = body || {};
    const valid = ['requested', 'confirmed', 'completed', 'cancelled'];
    if (!valid.includes(status)) {
      return { status: 400, data: { error: 'Status inválido.' } };
    }

    const schedule = await db
      .prepare(`
        SELECT ss.id, ss.user_id, sp.user_id as provider_user_id
        FROM service_schedules ss
        JOIN service_providers sp ON sp.id = ss.provider_id
        WHERE ss.id = ?
      `)
      .bind(scheduleId)
      .first<any>();

    if (!schedule) {
      return { status: 404, data: { error: 'Agendamento não encontrado.' } };
    }

    const isAdmin = (user.role === 'admin' || user.role === 'superadmin') && Boolean(user.two_factor_enabled);
    const isProviderOwner = schedule.provider_user_id === user.id;
    const isClientCancelling = schedule.user_id === user.id && status === 'cancelled';

    if (isProviderOwner && !user.two_factor_enabled) {
      return {
        status: 403,
        data: { error: 'Ative o 2FA para gerenciar agendamentos do prestador.', code: '2FA_REQUIRED' }
      };
    }

    if (!isAdmin && !isProviderOwner && !isClientCancelling) {
      return { status: 403, data: { error: 'Sem permissão para alterar este agendamento.' } };
    }

    await db.prepare('UPDATE service_schedules SET status = ? WHERE id = ?').bind(status, scheduleId).run();
    return { status: 200, data: { success: true, status } };
  }

  // GET /api/services/my-provider
  if (method === 'GET' && path === '/api/services/my-provider') {
    const check = requireVerifiedStaff2FA(user, ['prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;
    const provider = await db.prepare('SELECT * FROM service_providers WHERE user_id = ?').bind(user!.id).first<any>();
    return { status: 200, data: { provider: provider || null } };
  }

  // PUT /api/services/my-provider (Provider updates own profile — requires 2FA)
  if (method === 'PUT' && path === '/api/services/my-provider') {
    const check = requireVerifiedStaff2FA(user, ['prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const provider = await db.prepare('SELECT * FROM service_providers WHERE user_id = ?').bind(user!.id).first<any>();
    if (!provider) return { status: 404, data: { error: 'Perfil de prestador não encontrado.' } };

    const { business_name, specialty, description, phone, whatsapp, starting_price, asaas_wallet_id, photo_url } = body || {};

    if (phone && !isValidPhoneBR(phone)) {
      return { status: 400, data: { error: 'Telefone inválido. Use DDD + número.' } };
    }
    if (whatsapp && !isValidPhoneBR(whatsapp)) {
      return { status: 400, data: { error: 'WhatsApp inválido. Use DDD + número.' } };
    }
    if (photo_url) {
      const imgCheck = validateSafeExternalImageUrl(photo_url);
      if (!imgCheck.valid) return { status: 400, data: { error: imgCheck.error } };
    }
    if (starting_price !== undefined && (Number.isNaN(Number(starting_price)) || Number(starting_price) < 0)) {
      return { status: 400, data: { error: 'Valor inicial inválido.' } };
    }

    await db
      .prepare(`
        UPDATE service_providers SET
          business_name = COALESCE(?, business_name),
          specialty = COALESCE(?, specialty),
          description = COALESCE(?, description),
          phone = COALESCE(?, phone),
          whatsapp = COALESCE(?, whatsapp),
          photo_url = COALESCE(?, photo_url),
          starting_price = COALESCE(?, starting_price),
          asaas_wallet_id = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(
        business_name || null,
        specialty || null,
        description !== undefined ? description : null,
        phone ? formatPhoneBR(phone) : null,
        whatsapp ? formatPhoneBR(whatsapp) : null,
        photo_url || null,
        starting_price !== undefined ? Number(starting_price) : null,
        asaas_wallet_id !== undefined ? String(asaas_wallet_id).trim() || null : provider.asaas_wallet_id || null,
        provider.id
      )
      .run();

    const updated = await db.prepare('SELECT * FROM service_providers WHERE id = ?').bind(provider.id).first();
    return { status: 200, data: { success: true, provider: updated } };
  }

  // POST /api/services/providers/register (Logged-in user registers Service Provider profile)
  if (method === 'POST' && path === '/api/services/providers/register') {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };

    const existing = await db.prepare('SELECT * FROM service_providers WHERE user_id = ?').bind(user.id).first();
    if (existing) {
      return { status: 400, data: { error: 'Você já possui um perfil de prestador de serviços cadastrado.' } };
    }

    const {
      business_name,
      category_id,
      specialty,
      description,
      neighborhood,
      phone,
      whatsapp,
      cpf_cnpj,
      terms_accepted,
      starting_price,
      hourly_rate_estimate,
      photo_url
    } = body || {};

    const finalBusinessName = (business_name || user.name || '').trim();
    if (!finalBusinessName) {
      return { status: 400, data: { error: 'Nome profissional ou empresa é obrigatório.' } };
    }

    const effectiveCpfCnpj = cpf_cnpj || user.cpf_cnpj;
    if (!isValidCpfOrCnpj(effectiveCpfCnpj)) {
      return { status: 400, data: { error: 'Informe um CPF ou CNPJ válido para cadastrar seu perfil profissional.' } };
    }

    const effectivePhone = phone || whatsapp || user.phone;
    if (!isValidPhoneBR(effectivePhone)) {
      return { status: 400, data: { error: 'Informe um telefone/WhatsApp válido com DDD.' } };
    }

    if (!user.terms_accepted_at && !terms_accepted) {
      return { status: 400, data: { error: 'Você precisa aceitar os Termos de Uso e Política de Privacidade.' } };
    }

    let safePhotoUrl = 'https://images.unsplash.com/photo-1540569014015-19a7be504e3a?w=300&h=300&fit=crop&q=80';
    if (photo_url) {
      const checkPhoto = validateSafeExternalImageUrl(photo_url);
      if (!checkPhoto.valid) return { status: 400, data: { error: checkPhoto.error } };
      safePhotoUrl = checkPhoto.url!;
    }

    let validCategoryId = category_id || 'scat_obras';
    const catCheck = await db.prepare('SELECT id FROM service_categories WHERE id = ?').bind(validCategoryId).first<{ id: string }>();
    if (!catCheck) {
      const fallbackCat = await db.prepare('SELECT id FROM service_categories WHERE is_active = 1 ORDER BY sort_order ASC LIMIT 1').first<{ id: string }>();
      validCategoryId = fallbackCat?.id || 'scat_obras';
    }

    const baseSlug = slugifyText(finalBusinessName, 'prestador');
    let providerSlug = baseSlug;
    const slugTaken = await db.prepare('SELECT id FROM service_providers WHERE slug = ?').bind(providerSlug).first();
    if (slugTaken) {
      providerSlug = `${baseSlug}-${Math.floor(Math.random() * 899 + 100)}`;
    }

    const providerId = 'prov_' + crypto.randomUUID().slice(0, 10);
    const specialtyText = (specialty || '').trim() || `Serviços de ${finalBusinessName} em Canaã dos Carajás`;
    const price = Math.max(0, Number(starting_price ?? hourly_rate_estimate) || 80.0);
    const formattedPhone = formatPhoneBR(effectivePhone);
    const formattedWa = whatsapp ? formatPhoneBR(whatsapp) : formattedPhone;

    await db
      .prepare(`
        INSERT INTO service_providers (
          id, user_id, business_name, slug, photo_url, category_id, specialty,
          description, phone, whatsapp, neighborhoods_json, starting_price,
          availability_status, is_approved, is_featured
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', 1, 0)
      `)
      .bind(
        providerId,
        user.id,
        finalBusinessName,
        providerSlug,
        safePhotoUrl,
        validCategoryId,
        specialtyText,
        description || `Serviços profissionais de ${finalBusinessName} em Canaã dos Carajás.`,
        formattedPhone,
        formattedWa,
        JSON.stringify([neighborhood || 'Todos os bairros de Canaã dos Carajás']),
        price
      )
      .run();

    const legalVerRow = await db.prepare("SELECT value FROM platform_settings WHERE key = 'legal_docs_version'").first<{ value: string }>().catch(() => null);
    const docsVersion = legalVerRow?.value || '2.0';

    await db
      .prepare(`
        UPDATE users SET
          role = CASE WHEN role = 'cliente' THEN 'prestador' ELSE role END,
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

    const created = await db.prepare('SELECT * FROM service_providers WHERE id = ?').bind(providerId).first();
    return {
      status: 201,
      data: {
        success: true,
        provider: created,
        requires2FASetup: !user.two_factor_enabled
      }
    };
  }

  return null;
}
