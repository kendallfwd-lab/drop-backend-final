const frontendUrl = () => String(process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN || 'http://127.0.0.1:5173').replace(/\/$/, '');

export function mailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendTransactionalEmail({ to, subject, html }) {
  if (!mailConfigured()) return { sent: false, configured: false };
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, reply_to: process.env.EMAIL_REPLY_TO || undefined }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Resend rechazó el correo (${response.status}).`);
  return { sent: true, configured: true };
}

export function passwordResetEmail(code) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#171827"><h1>Confirmá que sos vos</h1><p>Recibimos una solicitud para recuperar tu contraseña de Drop Zone.</p><p>Escribí este código en la pantalla de recuperación:</p><div style="font-size:34px;letter-spacing:8px;font-weight:800;background:#f0efff;color:#5546d8;padding:18px;text-align:center;border-radius:12px">${code}</div><p>El código vence en 15 minutos y solo puede utilizarse una vez.</p></div>`;
}
