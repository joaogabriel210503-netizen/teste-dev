// Pedaços de HTML. Todo texto que vem de fora passa por esc().
export function esc(valor: unknown): string {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

const CAMINHOS: Record<string, string> = {
  calendario: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  usuario: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>',
  voltar: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  avancar: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>',
  cadeado: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  tarefas: '<path d="M9 6.5h10M9 12h10M9 17.5h10M4.8 6.5h.01M4.8 12h.01M4.8 17.5h.01"/>',
  sino: '<path d="M6 17.5h12l-1.4-2V11a4.6 4.6 0 0 0-9.2 0v4.5L6 17.5ZM10 20.5h4"/>',
  alerta: '<path d="M12 4.5 3.5 19.5h17L12 4.5ZM12 10v4.5M12 17h.01"/>',
  perdido: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  fechar: '<path d="M6 6l12 12M18 6 6 18"/>',
  whatsapp: '<path d="M4.5 19.5 5.7 16A8 8 0 1 1 8.5 18.6L4.5 19.5Z"/><path d="M9.5 9.5c.3 2 2.5 4.2 5 5"/>',
  sair: '<path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M15 8l4 4-4 4M19 12H9.5"/>'
};

export function icone(nome: keyof typeof CAMINHOS, tamanho = 22): string {
  return `<svg class="ic" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CAMINHOS[nome]}</svg>`;
}
