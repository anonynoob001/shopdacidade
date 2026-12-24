// Shop da Cidade - Notification & Optional Transactional Email Helper
import { DatabaseAdapter } from '../db';
import { getEnvVar } from './secrets';

export async function createNotification(
  db: DatabaseAdapter,
  params: {
    userId?: string | null;
    title: string;
    message: string;
    linkUrl?: string | null;
  }
): Promise<void> {
  if (!params.userId) return;
  try {
    await db
      .prepare(`
        INSERT INTO notifications (id, user_id, title, message, link_url, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, 0, CURRENT_TIMESTAMP)
      `)
      .bind(
        'notif_' + crypto.randomUUID().slice(0, 10),
        params.userId,
        params.title.slice(0, 140),
        params.message.slice(0, 500),
        params.linkUrl || null
      )
      .run();
  } catch (err) {
    console.warn('[Notifications] Failed to persist notification:', err);
  }
}

export async function sendOrderEmailIfConfigured(params: {
  to?: string | null;
  subject: string;
  text: string;
}): Promise<boolean> {
  const apiKey = getEnvVar('RESEND_API_KEY');
  const fromEmail = getEnvVar('RESEND_FROM_EMAIL') || 'no-reply@shopdacidade.com.br';
  if (!apiKey || !params.to) return false;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to],
        subject: params.subject,
        text: params.text
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}
