const CR_PHONE = /^506\d{8}$/;

export function normalizePhone(value, defaultCountry = '506') {
  const original = String(value || '').trim();
  if (!original) return { original: '', normalized: null, countryCode: null, valid: false };
  const digits = original.replace(/\D/g, '');
  const withCountry = digits.length === 8 && defaultCountry ? `${defaultCountry}${digits}` : digits;
  const normalized = withCountry ? `+${withCountry}` : null;
  const valid = withCountry.length >= 10 && withCountry.length <= 15 && (withCountry.startsWith('506') ? CR_PHONE.test(withCountry) : true);
  return { original, normalized: valid ? normalized : null, countryCode: withCountry.slice(0, withCountry.length - Math.min(8, withCountry.length)) || null, valid };
}

export function whatsappDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

export function buildInvoiceMessage(invoice) {
  const lines = Array.isArray(invoice.lines) ? invoice.lines : [];
  const detail = lines.slice(0, 8).map(line => `- ${line.productName} x${Number(line.quantity)}`).join('\n');
  return [
    `Hola ${invoice.customerName || ''},`,
    `Te compartimos tu comprobante comercial interno ${invoice.invoiceNumber}.`,
    detail,
    `Total: ₡${new Intl.NumberFormat('es-CR').format(Number(invoice.totalCRC || 0))}`,
    `Pago: ${invoice.paymentStatus || 'Pendiente'}${invoice.paymentMethod ? ` · ${invoice.paymentMethod}` : ''}`,
    invoice.deliveryAddress ? `Entrega: ${invoice.deliveryAddress}` : '',
    'Gracias por elegir Drop Zone CR.',
  ].filter(Boolean).join('\n');
}

export function buildWaMeUrl(recipient, message) {
  const digits = whatsappDigits(recipient);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
