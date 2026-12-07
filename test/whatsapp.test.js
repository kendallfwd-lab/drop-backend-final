import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoiceMessage, buildWaMeUrl, normalizePhone } from '../src/services/whatsapp.js';

test('normaliza un teléfono costarricense de ocho dígitos', () => {
  const result = normalizePhone('8888-7777');
  assert.equal(result.normalized, '+50688887777');
  assert.equal(result.valid, true);
});

test('rechaza un destinatario vacío', () => {
  assert.equal(normalizePhone('').valid, false);
});

test('prepara un enlace wa.me sin marcar un envío como realizado', () => {
  const message = buildInvoiceMessage({ invoiceNumber: 'DZ-2026-00001', customerName: 'Cliente', totalCRC: 8000, lines: [{ productName: 'AirPods', quantity: 1 }] });
  const url = buildWaMeUrl('+50688887777', message);
  assert.match(url, /^https:\/\/wa\.me\/50688887777\?text=/);
  assert.match(decodeURIComponent(url), /DZ-2026-00001/);
});
