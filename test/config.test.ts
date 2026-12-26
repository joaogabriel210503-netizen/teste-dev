import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carregarConfig, configPadrao } from '../src/config.ts';

test('sem variáveis, vale o padrão da spec', () => {
  assert.deepEqual(carregarConfig({}), configPadrao);
  assert.equal(configPadrao.abre, 480);
  assert.equal(configPadrao.fecha, 1320);
  assert.equal(configPadrao.expediente[6]?.[1], 720, 'sábado até 12h');
  assert.equal(configPadrao.expediente[0], null, 'domingo sem Expediente');
});

test('variáveis de ambiente trocam os valores, sem mexer no código', () => {
  const cfg = carregarConfig({ QUADRA_ABRE: '09:00', QUADRA_FECHA: '21:00', QUADRA_JANELA_DIAS: '14', QUADRA_PORTARIA: '+55 (11) 98765-4321' });
  assert.equal(cfg.abre, 540);
  assert.equal(cfg.fecha, 1260);
  assert.equal(cfg.janelaDias, 14);
  assert.equal(cfg.portaria, '5511987654321');
});

test('o Expediente vem do ambiente quando informado', () => {
  const cfg = carregarConfig({ QUADRA_EXPEDIENTE: '{"1":[540,1000],"6":null}' });
  assert.deepEqual(cfg.expediente[1], [540, 1000]);
  assert.equal(cfg.expediente[6], null);
  assert.equal(cfg.expediente[2], null, 'dia não informado fica sem Expediente');
});

test('valor inválido derruba a subida com uma mensagem clara', () => {
  assert.throws(() => carregarConfig({ QUADRA_ABRE: '8h' }), /QUADRA_ABRE/);
  assert.throws(() => carregarConfig({ QUADRA_JANELA_DIAS: 'muitos' }), /QUADRA_JANELA_DIAS/);
  assert.throws(() => carregarConfig({ QUADRA_ABRE: '22:00', QUADRA_FECHA: '08:00' }), /antes de/);
});

test('o nome do Condomínio vem do ambiente, com um padrão', () => {
  assert.equal(carregarConfig({}).condominio, 'Condomínio');
  assert.equal(carregarConfig({ QUADRA_CONDOMINIO: '  Jardim das Palmeiras ' }).condominio, 'Jardim das Palmeiras');
  assert.equal(carregarConfig({ QUADRA_CONDOMINIO: '   ' }).condominio, 'Condomínio');
});
