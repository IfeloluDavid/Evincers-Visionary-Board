import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** The address a ticket's QR code holds. Anyone holding the code holds the ticket, so it is never derived from a name. */
export const ticketUrl = (code: string) => `${window.location.origin}/ticket/${code}`;

/**
 * A QR code drawn black on white whatever the page theme, with a quiet border: dark-mode inversion would make it unscannable.
 */
export default function QrCode({ value, size = 260, label }: { value: string; size?: number; label: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    void QRCode.toDataURL(value, { errorCorrectionLevel: 'M', margin: 2, width: size * 2, color: { dark: '#000000', light: '#ffffff' } }).then(
      (url) => live && setSrc(url),
    );
    return () => {
      live = false;
    };
  }, [value, size]);
  return src ? <img className="qr" src={src} width={size} height={size} alt={label} /> : <div className="qr" style={{ width: size, height: size }} aria-hidden />;
}
