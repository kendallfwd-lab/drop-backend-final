import test from 'node:test';import assert from 'node:assert/strict';import{aggregateOrderQuantities,authorizedUnitPrice,calculateOrderPricing,hasValidOrderConsents,orderRequestHash,validateOrderOptions}from'../src/services/orderPricing.js';
test('uses an authorized variant price instead of a client price',()=>{const product={id:'adapter',category:'Accesorios',priceCRC:6500,selectionOptions:{variantLabel:'Potencia',variants:['20 W']},variants:JSON.stringify([{name:'20 W',priceCRC:5000}])};assert.equal(authorizedUnitPrice(product,['Potencia: 20 W']),5000)});
test('applies storefront discounts deterministically in the backend',()=>{const product={id:'estuches-iphone',category:'Accesorios',priceCRC:6000,variants:'[]'};assert.deepEqual(calculateOrderPricing([{product,quantity:3,options:[]}]),{subtotal:18000,discounts:[{id:'iphone-cases',amount:2000}],total:16000})});
test('rejects forged or unavailable model and color selections',()=>{const product={id:'case',priceCRC:6000,selectionOptions:{modelLabel:'Modelo de iPhone',models:['iPhone 17'],colors:[{name:'Azul'}]},variants:'[]'};assert.throws(()=>validateOrderOptions(product,['Modelo de iPhone: iPhone 15']),{status:409});assert.throws(()=>validateOrderOptions(product,['Color: Rojo']),{status:409});assert.doesNotThrow(()=>validateOrderOptions(product,['Modelo de iPhone: iPhone 17','Color: Azul']))});
test('aggregates duplicate product lines before stock reservation',()=>{assert.deepEqual([...aggregateOrderQuantities([{product:{id:'p1'},quantity:2},{product:{id:'p1'},quantity:3},{product:{id:'p2'},quantity:1}])],[['p1',5],['p2',1]])});
test('binds an idempotency key to the canonical order request',()=>{
 const request={customerName:' Ana ',customerEmail:'ANA@EXAMPLE.COM',items:[{productId:'p1',quantity:1,options:[]}]};
 const hash=orderRequestHash(request,'x'.repeat(32));
 assert.equal(hash,orderRequestHash({...request,customerName:'Ana',customerEmail:'ana@example.com'},'x'.repeat(32)));
 assert.notEqual(hash,orderRequestHash({...request,items:[{productId:'p1',quantity:2,options:[]}]},'x'.repeat(32)));
 assert.notEqual(hash,orderRequestHash({...request,marketingAccepted:true},'x'.repeat(32)));
});
test('requires explicit boolean consent values before accepting checkout',()=>{
 assert.equal(hasValidOrderConsents({privacyAccepted:true,termsAccepted:true,marketingAccepted:false}),true);
 assert.equal(hasValidOrderConsents({privacyAccepted:'false',termsAccepted:true,marketingAccepted:'false'}),false);
 assert.equal(hasValidOrderConsents({privacyAccepted:true,termsAccepted:false,marketingAccepted:true}),false);
});
