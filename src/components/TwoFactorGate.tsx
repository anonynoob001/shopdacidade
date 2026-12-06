// Shop da Cidade - Mandatory 2FA Enrollment Gate for Admins, Merchants & Providers
import { AlertCircle, CheckCircle2, Copy, KeyRound, LogOut, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { TwoFactorQrCode } from './TwoFactorQrCode';

interface TwoFactorGateProps {
  roleLabel: string;
  userEmail: string;
  onActivated: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const TwoFactorGate: React.FC<TwoFactorGateProps> = ({
  roleLabel,
  userEmail,
  onActivated,
  onLogout
}) => {
  const [loadingSetup, setLoadingSetup] = useState(true);
  const [secret, setSecret] = useState('');
  const [otpauthUri, setOtpauthUri] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [serverUtc, setServerUtc] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackups, setCopiedBackups] = useState(false);

  const loadSetup = async () => {
    setLoadingSetup(true);
    setError('');
    try {
      const res = await apiRequest<{
        success: boolean;
        secret: string;
        otpauth_uri?: string;
        qr_code_data_url: string;
        backup_codes: string[];
        server_utc?: string;
      }>('/api/auth/2fa/setup');
      setSecret(res.secret);
      setOtpauthUri(res.otpauth_uri || '');
      setQrCodeDataUrl(res.qr_code_data_url || '');
      setBackupCodes(res.backup_codes || []);
      setServerUtc(res.server_utc || '');
    } catch (err: any) {
      setError(err.message || 'Erro ao iniciar configuração 2FA.');
    } finally {
      setLoadingSetup(false);
    }
  };

  useEffect(() => {
    loadSetup();
  }, []);

  const handleCopySecret = () => {
    if (!secret) return;
    navigator.clipboard?.writeText(secret).catch(() => {});
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const handleCopyBackups = () => {
    if (!backupCodes.length) return;
    navigator.clipboard?.writeText(backupCodes.join('\n')).catch(() => {});
    setCopiedBackups(true);
    setTimeout(() => setCopiedBackups(false), 2000);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = totpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setError('Digite o código de 6 dígitos gerado pelo seu aplicativo autenticador.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/api/auth/2fa/verify-activate', {
        method: 'POST',
        body: JSON.stringify({
          secret,
          code: clean,
          backup_codes: backupCodes
        })
      });
      await onActivated();
    } catch (err: any) {
      setError(
        err.message ||
          'Código inválido. Confira se Data e Hora Automática está ativada no celular e tente novamente.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-lg overflow-hidden">
        <div className="bg-slate-950 text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Segurança Obrigatória • {roleLabel}
              </span>
              <h2 className="text-lg font-extrabold text-white">
                Ative a Autenticação em Duas Etapas (2FA)
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-950 leading-relaxed">
            Por segurança e proteção dos pedidos e repasses financeiros, contas com perfil <strong>{roleLabel}</strong> ({userEmail}) exigem 2FA via aplicativo autenticador (Google Authenticator, Authy ou Microsoft Authenticator) antes de liberar o painel.
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>{error}</p>
                {serverUtc && (
                  <p className="text-[11px] font-normal text-rose-700">
                    Horário do servidor (UTC): <strong>{new Date(serverUtc).toLocaleString('pt-BR', { timeZone: 'UTC' })} UTC</strong>. O aplicativo autenticador precisa estar sincronizado com o mesmo relógio oficial.
                  </p>
                )}
              </div>
            </div>
          )}

          {loadingSetup ? (
            <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
              Gerando chave criptográfica TOTP...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center space-y-3">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  1. Escaneie o QR Code no aplicativo
                </span>
                <TwoFactorQrCode otpauthUri={otpauthUri} serverQrDataUrl={qrCodeDataUrl} />
                <div className="w-full space-y-1.5 text-left">
                  <span className="text-[11px] font-semibold text-slate-500 block">
                    Ou digite a chave manualmente (Tipo: Baseado em tempo / TOTP):
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-800 break-all">
                      {secret}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0"
                    >
                      {copiedSecret ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedSecret ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={loadSetup}
                  className="text-[11px] text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer pt-1"
                >
                  <RefreshCw className="w-3 h-3" /> Gerar nova chave
                </button>
              </div>

              <div className="space-y-5">
                {backupCodes.length > 0 && (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-amber-600" />
                        2. Guarde seus códigos reserva (uso único)
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyBackups}
                        className="text-[11px] font-bold text-amber-900 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        {copiedBackups ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedBackups ? 'Copiados' : 'Copiar'}
                      </button>
                    </div>
                    <p className="text-[11px] text-amber-800">
                      Anote em local seguro caso troque ou perca o aparelho celular.
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      {backupCodes.map(c => (
                        <code
                          key={c}
                          className="px-2 py-1 rounded-lg bg-white border border-amber-200 font-mono text-[11px] text-center font-bold text-slate-800"
                        >
                          {c}
                        </code>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleActivate} className="space-y-3">
                  <label className="block text-xs font-bold text-slate-800">
                    3. Informe o código de 6 dígitos do aplicativo
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    required
                    value={totpCode}
                    onChange={e => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-300 text-center font-mono text-xl tracking-[0.4em] font-bold text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting || totpCode.length !== 6}
                    className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs transition shadow-md cursor-pointer"
                  >
                    {submitting ? 'Validando e ativando...' : 'Confirmar Código e Liberar Painel'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
