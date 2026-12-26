// Configuração do Condomínio: valores lidos do ambiente, sem tela de edição.
// Os padrões são os da spec. Horários em minutos desde a meia-noite (fuso único do Condomínio, UTC-3).

export type Expediente = Record<number, [number, number] | null>;

export type Config = {
  abre: number;
  fecha: number;
  bloco: number;
  limiteMin: number;
  limiteDiario: number;
  janelaDias: number;
  antecedenciaLongoH: number;
  cancelaH: number;
  avisoPrazoMin: number;
  expediente: Expediente;
  portaria: string;
  condominio: string;
};

export const configPadrao: Config = {
  abre: 8 * 60,
  fecha: 22 * 60,
  bloco: 30,
  limiteMin: 180,
  limiteDiario: 1,
  janelaDias: 30,
  antecedenciaLongoH: 24,
  cancelaH: 2,
  avisoPrazoMin: 60,
  // 0 = domingo. Segunda a sexta 8h–17h30, sábado 8h–12h, domingo sem Expediente.
  expediente: { 0: null, 1: [480, 1050], 2: [480, 1050], 3: [480, 1050], 4: [480, 1050], 5: [480, 1050], 6: [480, 720] },
  portaria: '',
  condominio: 'Condomínio'
};

function inteiro(env: NodeJS.ProcessEnv, nome: string, padrao: number, minimo: number): number {
  const bruto = env[nome];
  if (bruto === undefined || bruto === '') return padrao;
  const n = Number(bruto);
  if (!Number.isInteger(n) || n < minimo) throw new Error(`${nome} precisa ser um número inteiro maior ou igual a ${minimo}.`);
  return n;
}

function horario(env: NodeJS.ProcessEnv, nome: string, padrao: number): number {
  const bruto = env[nome];
  if (bruto === undefined || bruto === '') return padrao;
  const m = /^(\d{1,2}):(\d{2})$/.exec(bruto);
  const min = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  if (!m || Number(m[1]) > 24 || Number(m[2]) > 59 || min > 24 * 60) throw new Error(`${nome} precisa estar no formato HH:MM.`);
  return min;
}

function expediente(env: NodeJS.ProcessEnv, padrao: Expediente): Expediente {
  const bruto = env.QUADRA_EXPEDIENTE;
  if (bruto === undefined || bruto === '') return padrao;
  let lido: unknown;
  try { lido = JSON.parse(bruto); } catch { throw new Error('QUADRA_EXPEDIENTE precisa ser um JSON válido.'); }
  const resultado: Expediente = {};
  for (let dia = 0; dia <= 6; dia++) {
    const j = (lido as Record<string, unknown>)?.[String(dia)];
    if (j === null || j === undefined) { resultado[dia] = null; continue; }
    if (!Array.isArray(j) || j.length !== 2 || !j.every((n) => Number.isInteger(n) && n >= 0 && n <= 1440) || j[0] >= j[1]) {
      throw new Error(`QUADRA_EXPEDIENTE: o dia ${dia} precisa ser null ou [início, fim] em minutos.`);
    }
    resultado[dia] = [j[0], j[1]];
  }
  return resultado;
}

export function carregarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const p = configPadrao;
  const cfg: Config = {
    abre: horario(env, 'QUADRA_ABRE', p.abre),
    fecha: horario(env, 'QUADRA_FECHA', p.fecha),
    bloco: inteiro(env, 'QUADRA_BLOCO_MIN', p.bloco, 1),
    limiteMin: inteiro(env, 'QUADRA_LIMITE_MIN', p.limiteMin, 1),
    limiteDiario: inteiro(env, 'QUADRA_LIMITE_DIARIO', p.limiteDiario, 1),
    janelaDias: inteiro(env, 'QUADRA_JANELA_DIAS', p.janelaDias, 1),
    antecedenciaLongoH: inteiro(env, 'QUADRA_ANTECEDENCIA_LONGO_H', p.antecedenciaLongoH, 0),
    cancelaH: inteiro(env, 'QUADRA_CANCELA_H', p.cancelaH, 0),
    avisoPrazoMin: inteiro(env, 'QUADRA_AVISO_PRAZO_MIN', p.avisoPrazoMin, 1),
    expediente: expediente(env, p.expediente),
    portaria: (env.QUADRA_PORTARIA ?? p.portaria).replace(/\D/g, ''),
    condominio: (env.QUADRA_CONDOMINIO ?? '').trim() || p.condominio
  };
  if (cfg.abre >= cfg.fecha) throw new Error('QUADRA_ABRE precisa ser antes de QUADRA_FECHA.');
  if ((cfg.fecha - cfg.abre) % cfg.bloco !== 0) throw new Error('O Horário de funcionamento precisa caber em Blocos inteiros.');
  return cfg;
}
