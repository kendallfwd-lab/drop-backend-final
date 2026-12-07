import test from 'node:test';
import assert from 'node:assert/strict';
import { validEmail, validPassword, validRole, validPositiveInteger, redactPersonalData } from '../src/services/validation.js';
import { hasRole } from '../src/services/authorization.js';
import { canTransitionOrder } from '../src/services/orderRules.js';
import { AGENTS } from '../src/services/agentCatalog.js';
import { isProductPubliclyVisible, isVariantPubliclyVisible } from '../src/services/commercialVisibility.js';

test('validates customer and account email formats',()=>{
  assert.equal(validEmail('persona@example.cr'),true);
  assert.equal(validEmail('no-es-correo'),false);
  assert.equal(validEmail('x'.repeat(191)+'@example.cr'),false);
});
test('requires long passwords and valid business roles',()=>{
  assert.equal(validPassword('Asecure-password-12'),true);
  assert.equal(validPassword('short'),false);
  assert.equal(validRole('admin'),true);
  assert.equal(validRole('root'),false);
});
test('accepts positive integer stock/order quantities only',()=>{
  assert.equal(validPositiveInteger(2),true);
  assert.equal(validPositiveInteger(0),false);
  assert.equal(validPositiveInteger(1.5),false);
  assert.equal(validPositiveInteger('x'),false);
});
test('redacts email addresses and long numeric identifiers before AI processing',()=>{
  const safe=redactPersonalData('Contactar a cliente@example.com o llamar al 88881234. Total ₡29.400.');
  assert.equal(safe.includes('cliente@example.com'),false);
  assert.equal(safe.includes('88881234'),false);
  assert.equal(safe.includes('29.400'),true);
});
test('enforces route roles on the server side',()=>{
  assert.equal(hasRole({role:'admin'},['admin','colaborador']),true);
  assert.equal(hasRole({role:'auditor'},['admin','colaborador']),false);
  assert.equal(hasRole(null,['admin']),false);
});
test('applies restrictive commercial visibility to products and variants',()=>{
  assert.equal(isProductPubliclyVisible({active:1}),true);
  assert.equal(isProductPubliclyVisible({active:0}),false);
  assert.equal(isVariantPubliclyVisible({visible:false}),false);
  assert.equal(isVariantPubliclyVisible({active:false}),false);
  assert.equal(isVariantPubliclyVisible({visible:true,active:true}),true);
});
test('allows only forward order-state transitions',()=>{
  assert.equal(canTransitionOrder('Pendiente','Pagado'),true);
  assert.equal(canTransitionOrder('Pendiente','Cancelado'),true);
  assert.equal(canTransitionOrder('Despachado','Entregado'),true);
  assert.equal(canTransitionOrder('Entregado','Cancelado'),false);
  assert.equal(canTransitionOrder('Cancelado','Pagado'),false);
});
test('defines role-scoped business agents',()=>{
  assert.equal(AGENTS.length,11);
  assert.equal(new Set(AGENTS.map(agent=>agent.id)).size,11);
  assert.equal(AGENTS.some(agent=>agent.id==='product-studio'&&agent.roles.includes('admin')),true);
  assert.equal(AGENTS.some(agent=>agent.id==='theme-studio'&&agent.roles.includes('admin')),true);
  assert.equal(AGENTS.every(agent=>agent.name&&agent.purpose&&agent.input&&agent.output&&agent.roles.length),true);
});
