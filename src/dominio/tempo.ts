// Tempo no fuso único do Condomínio (UTC-3, sem horário de verão).
// Um "dia" é um texto AAAA-MM-DD no horário do Condomínio; "minutos" são minutos desde a meia-noite local.

const DESLOCAMENTO_MS = 3 * 3600_000;

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGOS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const doisDigitos = (n: number) => String(n).padStart(2, '0');

export function localDe(instante: Date): { dia: string; minutos: number; diaDaSemana: number } {
  const d = new Date(instante.getTime() - DESLOCAMENTO_MS);
  return {
    dia: `${d.getUTCFullYear()}-${doisDigitos(d.getUTCMonth() + 1)}-${doisDigitos(d.getUTCDate())}`,
    minutos: d.getUTCHours() * 60 + d.getUTCMinutes(),
    diaDaSemana: d.getUTCDay()
  };
}

function partes(dia: string): [number, number, number] {
  const [a, m, d] = dia.split('-').map(Number);
  return [a ?? 0, m ?? 1, d ?? 1];
}

export function instanteDe(dia: string, minutos: number): Date {
  const [a, m, d] = partes(dia);
  return new Date(Date.UTC(a, m - 1, d, 0, minutos) + DESLOCAMENTO_MS);
}

export function somaDias(dia: string, n: number): string {
  const [a, m, d] = partes(dia);
  const t = new Date(Date.UTC(a, m - 1, d) + n * 86_400_000);
  return `${t.getUTCFullYear()}-${doisDigitos(t.getUTCMonth() + 1)}-${doisDigitos(t.getUTCDate())}`;
}

export function diaValido(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  return somaDias(texto, 0) === texto;
}

export function diaDaSemana(dia: string): number {
  const [a, m, d] = partes(dia);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

export function hhmm(minutos: number): string {
  return `${doisDigitos(Math.floor(minutos / 60))}:${doisDigitos(minutos % 60)}`;
}

/** "08:00" vira "8h", "08:30" fica "08:30": como o app fala do Horário de funcionamento. */
export function horaCurta(minutos: number): string {
  return hhmm(minutos).replace(':00', 'h').replace(/^0/, '');
}

export function diaCurto(dia: string): string {
  const [, m, d] = partes(dia);
  return `${DIAS_CURTOS[diaDaSemana(dia)]} ${doisDigitos(d)}/${doisDigitos(m)}`;
}

export function diaExtenso(dia: string): string {
  const [, m, d] = partes(dia);
  return `${DIAS_LONGOS[diaDaSemana(dia)]}, ${d} de ${MESES[m - 1]}`;
}

export function diaMes(dia: string): string {
  const [, m, d] = partes(dia);
  return `${doisDigitos(d)}/${doisDigitos(m)}`;
}

/** "18:30" vira 1110; qualquer coisa que não seja HH:MM de um dia (00:00 a 23:59) vira null. */
export function minutosDe(texto: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(texto.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

/** 180 vira "3h", 150 vira "2h30", 30 vira "30 min". */
export function duracaoTexto(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h && m) return `${h}h${doisDigitos(m)}`;
  return h ? `${h}h` : `${m} min`;
}

/** "28/12 às 09:00". */
export function dataHoraCurta(instante: Date): string {
  const l = localDe(instante);
  return `${diaMes(l.dia)} às ${hhmm(l.minutos)}`;
}

/** Quanto falta de `de` até `ate`: "em 40 min", "em 3h30", "em 2 dias e 3h". */
export function faltaTexto(de: Date, ate: Date): string {
  const min = Math.round((ate.getTime() - de.getTime()) / 60000);
  if (min <= 0) return 'agora';
  if (min < 60) return `em ${min} min`;
  if (min < 1440) return `em ${Math.floor(min / 60)}h${min % 60 ? doisDigitos(min % 60) : ''}`;
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return `em ${d} ${d === 1 ? 'dia' : 'dias'}${h ? ` e ${h}h` : ''}`;
}
