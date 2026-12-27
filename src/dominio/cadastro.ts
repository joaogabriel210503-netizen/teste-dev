// Regras do cadastro de Moradores e do convite por e-mail. Sem banco, rede nem tela.
export const DIAS_DO_CONVITE = 7;

// Sem espaço, vírgula, ponto e vírgula, aspas nem < >: o campo é um endereço só, nunca uma lista nem "Nome <endereço>".
const EMAIL_VALIDO = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;
const MAX_NOME = 100;
const MAX_APARTAMENTO = 20;
const MAX_EMAIL = 254;
const MIN_SENHA = 10;
const MAX_SENHA = 128;

/** Espaços e quebras de linha viram um espaço só: o nome vai parar no assunto e no corpo de um e-mail. */
const compacto = (texto: string | undefined): string => (texto ?? '').replace(/\s+/g, ' ').trim();

export type CadastroValido = { ok: true; nome: string; email: string; apartamento: string };
export type CadastroRecusado = { ok: false; erro: 'nome' | 'email' | 'apartamento'; mensagem: string };

/** Nome, e-mail e Apartamento são obrigatórios, nessa ordem. O e-mail é guardado em minúsculas. */
export function validarCadastro(d: { nome?: string; email?: string; apartamento?: string }): CadastroValido | CadastroRecusado {
  const nome = compacto(d.nome);
  if (!nome) return { ok: false, erro: 'nome', mensagem: 'Informe o nome do Morador.' };
  if (nome.length > MAX_NOME) return { ok: false, erro: 'nome', mensagem: `O nome pode ter até ${MAX_NOME} caracteres.` };
  const email = (d.email ?? '').trim().toLowerCase();
  if (!EMAIL_VALIDO.test(email) || email.length > MAX_EMAIL) return { ok: false, erro: 'email', mensagem: 'Informe um e-mail válido, como nome@exemplo.com.' };
  const apartamento = compacto(d.apartamento);
  if (!apartamento) return { ok: false, erro: 'apartamento', mensagem: 'Informe o Apartamento. Só quem mora no Condomínio entra no app.' };
  if (apartamento.length > MAX_APARTAMENTO) return { ok: false, erro: 'apartamento', mensagem: `O Apartamento pode ter até ${MAX_APARTAMENTO} caracteres.` };
  return { ok: true, nome, email, apartamento };
}

export const vencimentoDoConvite = (criadoEm: Date): Date => new Date(criadoEm.getTime() + DIAS_DO_CONVITE * 24 * 3600_000);

/** Com 7 dias exatos o convite ainda vale; depois disso, venceu. */
export const conviteVenceu = (expiraEm: Date, agora: Date): boolean => agora > expiraEm;

export function validarSenhaNova(senha: string, confirmacao: string): { ok: true } | { ok: false; mensagem: string } {
  if (senha.length < MIN_SENHA) return { ok: false, mensagem: `A senha precisa ter pelo menos ${MIN_SENHA} caracteres.` };
  if (senha.length > MAX_SENHA) return { ok: false, mensagem: `A senha pode ter até ${MAX_SENHA} caracteres.` };
  if (senha !== confirmacao) return { ok: false, mensagem: 'As senhas não conferem.' };
  return { ok: true };
}

export function emailDoConvite(o: { nome: string; apartamento: string; convidadoPor: string; condominio: string; link: string }): { assunto: string; texto: string } {
  return {
    assunto: `Seu convite para agendar a Quadra do ${o.condominio}`,
    texto: `Olá, ${o.nome.split(' ')[0]}.

${o.convidadoPor} cadastrou você (Apto ${o.apartamento}) para agendar a Quadra do ${o.condominio} pelo app Jogo Marcado.

Crie sua senha e entre pelo link abaixo. O link vale por ${DIAS_DO_CONVITE} dias e só pode ser usado uma vez:

${o.link}

Se você não esperava este convite, ignore este e-mail.
`
  };
}

export type MudancaDePapel = { pode: true } | { pode: false; motivo: string };

/** Todo Aprovador tem o mesmo poder, mas ninguém tira o próprio papel: outro Aprovador precisa fazer isso. */
export function validarMudancaDePapel(o: { atorId: string; alvoId: string; dar: boolean }): MudancaDePapel {
  if (o.atorId === o.alvoId && !o.dar) return { pode: false, motivo: 'Você não pode tirar o próprio papel. Peça a outro Aprovador.' };
  return { pode: true };
}
