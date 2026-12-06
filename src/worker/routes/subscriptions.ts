// Shop da Cidade - Subscription Plans & Partner Billing Routes (2FA-Protected & Local QR Code)
import QRCode from 'qrcode';
import { DatabaseAdapter } from '../db';
import { ApiRequest, requireVerifiedStaff2FA } from '../router';
import { AsaasService, getAsaasConfig } from '../services/asaas';
import { isValidCpfOrCnpj, normalizeDigits } from '../utils/security';

function generatePlanPixPayload(key: string, beneficiary: string, city: string, amount: number, txid: string): string {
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

export async function activateSubscriptionRecord(db: DatabaseAdapter, subscriptionId: string) {
  const sub = await db.prepare('SELECT * FROM user_subscriptions WHERE id = ?').bind(subscriptionId).first<any>();
  if (!sub) return null;

  const plan = await db.prepare('SELECT * FROM subscription_plans WHERE id = ?').bind(sub.plan_id).first<any>();
  if (!plan) return null;

  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await db
    .prepare(`
      UPDATE user_subscriptions
      SET status = 'canceled'
      WHERE user_id = ? AND target_id = ? AND id != ? AND status = 'active'
    `)
    .bind(sub.user_id, sub.target_id, sub.id)
    .run();

  await db
    .prepare(`
      UPDATE user_subscriptions
      SET status = 'active', started_at = ?, expires_at = ?
      WHERE id = ?
    `)
    .bind(nowIso, expiresAt, sub.id)
    .run();

  if (plan.target_audience === 'lojista') {
    await db
      .prepare(`
        UPDATE stores
        SET plan_id = ?, is_featured = CASE WHEN ? = 1 THEN 1 ELSE is_featured END, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(plan.id, plan.highlight_included ? 1 : 0, sub.target_id)
      .run();
  } else if (plan.target_audience === 'prestador') {
    await db
      .prepare(`
        UPDATE service_providers
        SET is_featured = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .bind(plan.highlight_included ? 1 : 0, sub.target_id)
      .run();
  }

  return { subscriptionId: sub.id, plan, expiresAt };
}

export async function handleSubscriptionsRoutes(req: ApiRequest, db: DatabaseAdapter) {
  const { method, path, body, user } = req;

  // GET /api/subscriptions/my (Requires partner/admin + 2FA)
  if (method === 'GET' && path === '/api/subscriptions/my') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const audience = user!.role === 'prestador' ? 'prestador' : 'lojista';
    const plansRes = await db
      .prepare('SELECT * FROM subscription_plans WHERE target_audience = ? AND is_active = 1 ORDER BY price ASC')
      .bind(audience)
      .all<any>();

    let targetId = '';
    let currentPlanId = audience === 'lojista' ? 'plan_store_free' : 'plan_pro_free';
    let activeProductCount = 0;

    if (audience === 'lojista') {
      const store = await db.prepare('SELECT id, plan_id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
      if (store) {
        targetId = store.id;
        currentPlanId = store.plan_id || 'plan_store_free';
        const cnt = await db.prepare('SELECT COUNT(*) as total FROM products WHERE store_id = ? AND is_active = 1').bind(store.id).first<{ total: number }>();
        activeProductCount = cnt?.total || 0;
      }
    } else {
      const prov = await db.prepare('SELECT id, is_featured FROM service_providers WHERE user_id = ?').bind(user!.id).first<any>();
      if (prov) {
        targetId = prov.id;
        currentPlanId = prov.is_featured ? 'plan_pro_vip' : 'plan_pro_free';
      }
    }

    const activeSub = targetId
      ? await db
          .prepare(`
            SELECT * FROM user_subscriptions
            WHERE user_id = ? AND target_id = ? AND status = 'active'
            ORDER BY created_at DESC LIMIT 1
          `)
          .bind(user!.id, targetId)
          .first<any>()
      : null;

    if (activeSub?.plan_id) {
      currentPlanId = activeSub.plan_id;
    }

    const plans = plansRes.results || [];
    const currentPlan = plans.find((p: any) => p.id === currentPlanId) || plans[0] || null;
    const defaultCommSetting = await db.prepare("SELECT value FROM platform_settings WHERE key = 'default_commission_rate'").first<{ value: string }>();
    const baseCommission = parseFloat(defaultCommSetting?.value || '8.0');
    const effectiveCommission = Math.max(0, Number((baseCommission - Number(currentPlan?.commission_discount_percent || 0)).toFixed(2)));

    return {
      status: 200,
      data: {
        audience,
        targetId,
        currentPlan,
        activeSubscription: activeSub || null,
        activeProductCount,
        baseCommission,
        effectiveCommission,
        plans
      }
    };
  }

  // POST /api/subscriptions/subscribe (Requires partner/admin + 2FA)
  if (method === 'POST' && path === '/api/subscriptions/subscribe') {
    const check = requireVerifiedStaff2FA(user, ['lojista', 'prestador', 'admin', 'superadmin']);
    if (!check.ok) return check.response;

    const { planId, cpfCnpj } = body || {};
    if (!planId) {
      return { status: 400, data: { error: 'Selecione um plano válido.' } };
    }

    const plan = await db.prepare('SELECT * FROM subscription_plans WHERE id = ? AND is_active = 1').bind(planId).first<any>();
    if (!plan) {
      return { status: 404, data: { error: 'Plano de assinatura não encontrado.' } };
    }

    let targetId = '';
    if (plan.target_audience === 'lojista') {
      const store = await db.prepare('SELECT id FROM stores WHERE user_id = ?').bind(user!.id).first<any>();
      if (!store) return { status: 400, data: { error: 'Cadastre sua loja antes de assinar um plano.' } };
      targetId = store.id;
    } else {
      const prov = await db.prepare('SELECT id FROM service_providers WHERE user_id = ?').bind(user!.id).first<any>();
      if (!prov) return { status: 400, data: { error: 'Cadastre seu perfil de prestador antes de assinar um plano.' } };
      targetId = prov.id;
    }

    const subId = 'sub_' + crypto.randomUUID().slice(0, 10);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    if (Number(plan.price) <= 0) {
      await db
        .prepare(`
          INSERT INTO user_subscriptions (id, user_id, target_id, plan_id, status, started_at, expires_at)
          VALUES (?, ?, ?, ?, 'pending', CURRENT_TIMESTAMP, ?)
        `)
        .bind(subId, user!.id, targetId, plan.id, expiresAt)
        .run();

      await activateSubscriptionRecord(db, subId);
      return {
        status: 200,
        data: {
          success: true,
          activatedImmediately: true,
          subscriptionId: subId,
          plan
        }
      };
    }

    const effectiveDoc = cpfCnpj || user!.cpf_cnpj;
    if (effectiveDoc && !isValidCpfOrCnpj(effectiveDoc)) {
      return { status: 400, data: { error: 'CPF ou CNPJ inválido para faturamento.' } };
    }

    await db
      .prepare(`
        INSERT INTO user_subscriptions (id, user_id, target_id, plan_id, status, started_at, expires_at)
        VALUES (?, ?, ?, ?, 'pending', CURRENT_TIMESTAMP, ?)
      `)
      .bind(subId, user!.id, targetId, plan.id, expiresAt)
      .run();

    const asaasConfig = await getAsaasConfig(db);
    const hasAsaas = Boolean(asaasConfig.apiKey && asaasConfig.apiKey.trim().length > 10);

    let pixCode = '';
    let pixQrBase64 = '';
    let chargeId: string | null = null;

    if (hasAsaas) {
      try {
        const asaas = new AsaasService(asaasConfig);
        const pixRes = await asaas.createPixCharge({
          orderId: subId,
          amount: Number(plan.price),
          description: `Assinatura ${plan.name} - Shop da Cidade`,
          customer: {
            name: user!.name,
            email: user!.email,
            phone: user!.phone,
            cpfCnpj: effectiveDoc ? normalizeDigits(effectiveDoc) : undefined
          }
        });
        chargeId = pixRes.chargeId;
        pixCode = pixRes.pixCode || '';
        pixQrBase64 = pixRes.pixQrBase64 || '';
      } catch (err: any) {
        return { status: 400, data: { error: err?.message || 'Erro ao gerar cobrança PIX da assinatura no Asaas.' } };
      }
    } else {
      const pixSetting = await db.prepare("SELECT value FROM platform_settings WHERE key = 'pix_key'").first<{ value: string }>();
      const pixBeneficiary = await db.prepare("SELECT value FROM platform_settings WHERE key = 'pix_beneficiary'").first<{ value: string }>();
      const pixKey = String(pixSetting?.value || '').trim();
      const beneficiary = String(pixBeneficiary?.value || '').trim() || 'SHOP DA CIDADE';
      if (!pixKey) {
        return {
          status: 400,
          data: { error: 'Chave Pix ou gateway Asaas ainda não configurados no Painel Admin.' }
        };
      }
      pixCode = generatePlanPixPayload(pixKey, beneficiary, 'CANAA DOS CARAJAS', Number(plan.price), subId.toUpperCase());
      try {
        pixQrBase64 = await QRCode.toDataURL(pixCode, { width: 260, margin: 1 });
      } catch {
        pixQrBase64 = '';
      }
    }

    return {
      status: 201,
      data: {
        success: true,
        activatedImmediately: false,
        subscriptionId: subId,
        chargeId,
        gateway: hasAsaas ? 'asaas' : 'local_pix',
        amount: Number(plan.price),
        pixCode,
        pixQrBase64,
        plan
      }
    };
  }

  // GET /api/subscriptions/:id/status
  const subStatusMatch = path.match(/^\/api\/subscriptions\/([a-zA-Z0-9_-]+)\/status$/);
  if (method === 'GET' && subStatusMatch) {
    if (!user) return { status: 401, data: { error: 'Autenticação necessária.' } };
    const subId = subStatusMatch[1];
    const sub = await db.prepare('SELECT * FROM user_subscriptions WHERE id = ?').bind(subId).first<any>();
    if (!sub) return { status: 404, data: { error: 'Assinatura não encontrada.' } };
    if (sub.user_id !== user.id && !((user.role === 'admin' || user.role === 'superadmin') && user.two_factor_enabled)) {
      return { status: 403, data: { error: 'Acesso negado.' } };
    }
    return { status: 200, data: { status: sub.status, subscription: sub } };
  }

  // POST /api/subscriptions/:id/activate (Admin + 2FA only)
  const subActivateMatch = path.match(/^\/api\/subscriptions\/([a-zA-Z0-9_-]+)\/activate$/);
  if (method === 'POST' && subActivateMatch) {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) return check.response;

    const subId = subActivateMatch[1];
    const res = await activateSubscriptionRecord(db, subId);
    if (!res) return { status: 404, data: { error: 'Assinatura não encontrada.' } };
    return { status: 200, data: { success: true, ...res } };
  }

  // GET /api/admin/plans (Admin + 2FA only)
  if (method === 'GET' && path === '/api/admin/plans') {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) return check.response;

    const [plansRes, subsRes] = await Promise.all([
      db.prepare('SELECT * FROM subscription_plans ORDER BY target_audience ASC, price ASC').all(),
      db
        .prepare(`
          SELECT us.*, sp.name as plan_name, sp.price as plan_price, u.name as user_name, u.email as user_email
          FROM user_subscriptions us
          JOIN subscription_plans sp ON sp.id = us.plan_id
          JOIN users u ON u.id = us.user_id
          ORDER BY us.created_at DESC
          LIMIT 50
        `)
        .all()
    ]);

    return {
      status: 200,
      data: {
        plans: plansRes.results || [],
        subscriptions: subsRes.results || []
      }
    };
  }

  // PUT /api/admin/plans/:id (Admin + 2FA only)
  const planPutMatch = path.match(/^\/api\/admin\/plans\/([a-zA-Z0-9_-]+)$/);
  if (method === 'PUT' && planPutMatch) {
    const check = requireVerifiedStaff2FA(user, ['admin', 'superadmin']);
    if (!check.ok) return check.response;

    const planId = planPutMatch[1];
    const { name, price, product_limit, commission_discount_percent, highlight_included, description, is_active } = body || {};

    await db
      .prepare(`
        UPDATE subscription_plans SET
          name = COALESCE(?, name),
          price = COALESCE(?, price),
          product_limit = COALESCE(?, product_limit),
          commission_discount_percent = COALESCE(?, commission_discount_percent),
          highlight_included = COALESCE(?, highlight_included),
          description = COALESCE(?, description),
          is_active = COALESCE(?, is_active)
        WHERE id = ?
      `)
      .bind(
        name || null,
        price !== undefined ? Math.max(0, Number(price)) : null,
        product_limit !== undefined ? Math.max(1, Number(product_limit)) : null,
        commission_discount_percent !== undefined ? Math.max(0, Number(commission_discount_percent)) : null,
        highlight_included !== undefined ? (highlight_included ? 1 : 0) : null,
        description !== undefined ? description : null,
        is_active !== undefined ? (is_active ? 1 : 0) : null,
        planId
      )
      .run();

    const updated = await db.prepare('SELECT * FROM subscription_plans WHERE id = ?').bind(planId).first();
    return { status: 200, data: { success: true, plan: updated } };
  }

  return null;
}
