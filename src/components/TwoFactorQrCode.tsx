// Shop da Cidade - Client-Side Resilient 2FA QR Code Renderer
import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';

interface TwoFactorQrCodeProps {
  otpauthUri?: string;
  serverQrDataUrl?: string;
  alt?: string;
  className?: string;
}

export const TwoFactorQrCode: React.FC<TwoFactorQrCodeProps> = ({
  otpauthUri,
  serverQrDataUrl,
  alt = 'QR Code 2FA TOTP',
  className = 'w-48 h-48 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs'
}) => {
  const [renderedUrl, setRenderedUrl] = useState<string>(serverQrDataUrl || '');

  useEffect(() => {
    let active = true;
    if (otpauthUri) {
      QRCode.toDataURL(otpauthUri, {
        width: 256,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      })
        .then(url => {
          if (active && url) setRenderedUrl(url);
        })
        .catch(() => {
          if (active && serverQrDataUrl) setRenderedUrl(serverQrDataUrl);
        });
    } else if (serverQrDataUrl) {
      setRenderedUrl(serverQrDataUrl);
    }
    return () => {
      active = false;
    };
  }, [otpauthUri, serverQrDataUrl]);

  if (!renderedUrl) {
    return (
      <div className={`${className} flex items-center justify-center text-[11px] text-slate-400`}>
        Gerando QR Code...
      </div>
    );
  }

  return <img src={renderedUrl} alt={alt} className={className} />;
};
