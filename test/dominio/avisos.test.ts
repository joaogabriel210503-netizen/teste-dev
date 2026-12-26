import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { configPadrao as cfg } from '../../src/config.ts';
import { avisoDePrazoDevido, linkDaPortaria, textoDoAvisoDePrazo, telefoneDaPortaria } from '../../src/dominio/avisos.ts';

const em = (texto: string) => new Date(`${texto}:00-03:00`);

describe('quando o aviso de 1h antes do prazo é devido', () => {
  const prazo = em('2027-01-05T09:00');

  test('um segundo antes de prazo − 60 min ainda não; no instante exato já é devido', () => {
    assert.equal(avisoDePrazoDevido(prazo, new Date(em('2027-01-05T08:00').getTime() - 1000), cfg), false);
    assert.equal(avisoDePrazoDevido(prazo, em('2027-01-05T08:00'), cfg), true);
    assert.equal(avisoDePrazoDevido(prazo, em('2027-01-05T08:59'), cfg), true);
  });

  test('a antecedência vem da configuração', () => {
    const quinze = { ...cfg, avisoPrazoMin: 15 };
    assert.equal(avisoDePrazoDevido(prazo, em('2027-01-05T08:44'), quinze), false);
    assert.equal(avisoDePrazoDevido(prazo, em('2027-01-05T08:45'), quinze), true);
  });
});

describe('texto do aviso de 1h', () => {
  test('diz o pedido, a hora do prazo e manda falar com a Portaria', () => {
    assert.deepEqual(textoDoAvisoDePrazo({ inicio: em('2027-01-06T09:00'), prazo: em('2027-01-05T09:00') }), {
      titulo: 'Seu pedido vence em 1 hora',
      texto: 'O pedido de 06/01 às 09:00 ainda está sem decisão e vence às 09:00 de 05/01. Sem decisão até lá, ele é negado. Fale com a Portaria para cobrar.'
    });
  });
});

describe('link da Portaria', () => {
  const pedido = { nome: 'Marina Duarte', apartamento: '304', referencia: 'A1B2C3D4', inicio: em('2027-01-06T09:00') };
  const texto = 'Olá, sou Marina Duarte (Apto 304). Meu pedido A1B2C3D4 para 06/01 às 09:00 ainda está sem decisão. Podem me ajudar?';

  test('usa o número da configuração e a mensagem pronta, com o texto codificado na URL', () => {
    const l = linkDaPortaria(pedido, '5511987654321');
    assert.ok(l);
    assert.equal(l.texto, texto);
    assert.equal(l.url, `https://wa.me/5511987654321?text=${encodeURIComponent(texto)}`);
    assert.match(l.url, /text=Ol%C3%A1%2C%20sou%20Marina%20Duarte%20\(Apto%20304\)/);
  });

  test('sem número configurado não há link', () => {
    assert.equal(linkDaPortaria(pedido, ''), null);
  });

  test('o texto digitado pelo Morador não escapa da URL', () => {
    const l = linkDaPortaria({ ...pedido, nome: 'Zé & Cia #1?x=y' }, '5511987654321');
    assert.ok(l);
    assert.ok(!l.url.slice(l.url.indexOf('?text=') + 6).match(/[&#?= ]/), 'só texto codificado depois de ?text=');
  });

  test('o telefone aparece formatado para o Morador', () => {
    assert.equal(telefoneDaPortaria('5511987654321'), '+55 (11) 98765-4321');
  });
});
