import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { calculate, assertTransition, today } from '../src/modules/quotations/domain/quotation';
const base=()=>({title:'Teste',partyId:randomUUID(),validUntil:'2099-12-31',terms:'Entrega a combinar',items:[{catalogId:randomUUID(),description:'Item',unit:'M2',quantity:'0.125',unitPrice:'0.12',unitCost:'0.04'}]});
test('orçamento usa half-up por linha e conserva centavos, desconto, frete e margem',()=>{const result=calculate({...base(),discount:'0.01',freight:'0.10',freightCost:'0.02'});assert.equal(result.items[0].lineTotal,'0.02');assert.equal(result.items[0].lineCost,'0.01');assert.equal(result.total,'0.11');assert.equal(result.totalCost,'0.03');assert.equal(result.profit,'0.08');assert.equal(result.margin,'72.73');const zero=calculate({...base(),discount:'0.02'});assert.equal(zero.margin,null);assert.equal(zero.profit,'-0.01');});
test('orçamento rejeita preço numérico, descontos excessivos, zero quantidade, precisão e total excessivos',()=>{const b=base();for(const row of [{...b.items[0],unitPrice:0.1},{...b.items[0],quantity:'0'},{...b.items[0],quantity:'0.0001'},{...b.items[0],quantity:'999999999',unitPrice:'999999999.99'}])assert.throws(()=>calculate({...b,items:[row]}));assert.throws(()=>calculate({...b,discount:'1.00'}));assert.throws(()=>calculate({...b,status:'ACCEPTED'}));});
test('estado do orçamento separa aprovação, envio e aceite e bloqueia validade vencida',()=>{assert.doesNotThrow(()=>assertTransition('DRAFT','REVIEW','',today()));assert.throws(()=>assertTransition('DRAFT','ACCEPTED','Cliente confirmou','2099-12-31'));assert.throws(()=>assertTransition('SENT','ACCEPTED','','2099-12-31'));assert.throws(()=>assertTransition('REVIEW','APPROVED','','2000-01-01'));assert.throws(()=>assertTransition('ACCEPTED','DRAFT','Reabrir','2099-12-31'));});

test('planejamento conserva responsáveis únicos e valida o período e a entrega', () => {
  const user = randomUUID();
  const planning = { deliveryDate: null, startDate: '2099-08-02', endDate: '2099-08-04', assignmentType: 'PEOPLE', assigneeIds: [user, user] };
  assert.deepEqual(calculate({ ...base(), planning }).planning?.assigneeIds, [user]);
  assert.equal(calculate({ ...base(), planning }).planning?.scheduleType, 'service');
  assert.equal(calculate({ ...base(), planning: { ...planning, scheduleType: 'product' } }).planning?.scheduleType, 'product');
  assert.throws(() => calculate({ ...base(), planning: { ...planning, scheduleType: 'product', startDate: '2099-02-30' } }));
  assert.throws(() => calculate({ ...base(), planning: { ...planning, endDate: '2099-08-01' } }));
  assert.throws(() => calculate({ ...base(), planning: { ...planning, deliveryDate: '2099-08-02' } }));
  assert.throws(() => calculate({ ...base(), planning: { ...planning, assigneeIds: ['invalid'] } }));
});

test('orçamento aceita cliente e condições opcionais e ainda rejeita identificador malformado', () => {
  for (const partyId of [null, '', undefined]) {
    const result = calculate({ ...base(), partyId, terms: '' });
    assert.equal(result.partyId, null);
    assert.equal(result.terms, '');
  }
  assert.throws(() => calculate({ ...base(), partyId: 'cliente-invalido' }));
});

test('medidas de orçamento são preservadas e precisam corresponder à quantidade',()=>{const b=base();const line={...b.items[0],quantity:'150',dimensions:{length:'10',width:'15'}};assert.equal(calculate({...b,items:[line]}).items[0].dimensions?.width,'15.000');assert.throws(()=>calculate({...b,items:[{...line,quantity:'149'}]}));});
