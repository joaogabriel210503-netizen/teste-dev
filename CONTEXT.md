# Reserva de áreas comuns

App fictício para reservar horários de espaços compartilhados de um condomínio. A primeira versão cobre só a quadra.

## Linguagem

**Condomínio**:
O conjunto residencial dono dos espaços que podem ser reservados. O app atende um condomínio só.

**Morador**:
Pessoa que vive no Condomínio e tem login próprio no app. Só quem age no papel de Morador faz Agendamentos, e cada Agendamento tem um Morador responsável. Quem cadastra o Morador, informando o Apartamento, é um Aprovador, e o Morador recebe um Convite por e-mail para criar a senha.
_Evitar_: Usuário, visitante, convidado

**Quadra**:
A quadra de futsal do condomínio. É o único espaço reservável da primeira versão.
_Evitar_: Campo, ginásio

**Agendamento**:
O pedido de uso da Quadra por uma sequência de Blocos, com início e fim escolhidos por quem agenda, dentro do horário de funcionamento.
_Evitar_: Reserva, marcação

**Bloco**:
Uma fatia de 30 minutos da agenda da Quadra. Todo Agendamento começa e termina na fronteira de um Bloco (por exemplo 18h00, 18h30).
_Evitar_: Slot, horário

**Horário de funcionamento**:
A janela em que a Quadra pode ser usada: das 8h às 22h. Todo Agendamento termina até as 22h.

**Limite de três horas**:
A duração máxima de um Agendamento que se confirma sem Aprovação. Acima disso, o Agendamento depende de Aprovação.

**Aprovação**:
A decisão de um Aprovador sobre um Agendamento acima do Limite de três horas. Ou aprova, ou recusa com uma observação escrita.

**Aprovador**:
Quem decide uma Aprovação: o fiscal (administrativo), o síndico, o subsíndico ou outro papel da administração do Condomínio. A portaria não decide. Fiscal e administrativo são a mesma função. Todo Aprovador tem o mesmo poder, e um Aprovador pode dar ou tirar o papel de outra pessoa, mas não o próprio. Um Aprovador que também mora no Condomínio (tem Apartamento) troca de papel pelo seletor no topo do app e agenda como Morador. Se decidir o próprio pedido, a Aprovação é marcada como autoaprovação na auditoria.
_Evitar_: Gestor, moderador

**Convite**:
E-mail enviado ao Morador recém-cadastrado, com um link para criar a própria senha. O link vale 7 dias, e o Aprovador reenvia quando vence. É o único e-mail que o app envia.
_Evitar_: Senha temporária

**Agendamento pendente**:
Agendamento acima do Limite de três horas que aguarda Aprovação. Ocupa os Blocos desde o pedido; se a Aprovação for negada, os Blocos voltam a ficar livres.

**Prazo de Aprovação**:
O momento limite para decidir um Agendamento pendente: 24h antes do início do Agendamento. Se esse momento cair fora do Expediente administrativo ou na última hora dele, o prazo passa para 1h antes do fim do próximo Expediente. O Morador é avisado 1h antes do prazo vencer, com o contato da Portaria. Sem decisão até lá, o pedido é tratado como negado. Por isso, com menos de 24h para o início, só se aceitam Agendamentos dentro do Limite de três horas.

**Expediente administrativo**:
O turno em que a administração do Condomínio atende e decide Aprovações: segunda a sexta das 8h às 17h30, sábado das 8h às 12h, sem expediente aos domingos. O intervalo de almoço existe, mas o Morador não o vê.

**Portaria**:
A portaria do Condomínio. Não usa o app nem decide Aprovações; é só o contato que o Morador procura para cobrar um Agendamento pendente.

**Convite**:
O e-mail com um link para a pessoa cadastrada por um Aprovador criar a própria senha e entrar no app. O link vale por 7 dias e só pode ser usado uma vez; o Aprovador reenvia quando vence, e o reenvio invalida o link anterior. Não há "esqueci a senha": quem perde o acesso pede um novo Convite. É o único e-mail que o produto envia.

**Aviso**:
Mensagem que o app deixa para um Morador sobre um pedido dele: aprovado, recusado, expirado, ou "vence em 1 hora" (1h antes do Prazo de Aprovação, com o contato da Portaria). Só existe dentro do app: não há WhatsApp, e-mail nem push, e o único canal externo é o link para a Portaria. O Aprovador não recebe Avisos; ele vê a fila de pedidos pendentes.

**Cancelamento**:
O Morador responsável desfaz o próprio Agendamento, liberando os Blocos. Só é possível até 2 horas antes do início; depois disso o Agendamento segue valendo. A regra vale também para o Agendamento aprovado. Um Agendamento pendente pode ser cancelado a qualquer momento antes da decisão.

**Limite diário**:
Cada Apartamento pode ter no máximo um Agendamento por dia, somando todos os seus Moradores, para ninguém monopolizar a Quadra. Um Agendamento pendente já conta; se for recusado ou expirar, o limite do dia volta.

**Apartamento**:
A unidade residencial do Condomínio à qual cada Morador pertence. Vários Moradores podem dividir o mesmo Apartamento.
_Evitar_: Unidade, casa

**Janela de agendamento**:
O período em que a agenda da Quadra está aberta: do momento atual até 30 dias à frente.

**Justificativa**:
A observação escrita por quem agenda para explicar por que precisa de mais que o Limite de três horas. É obrigatória nesse caso.

**Área comum**:
Qualquer espaço compartilhado do condomínio que pode ser reservado (quadra, lavagem de carro, biblioteca, salão de festas). Só a Quadra existe por enquanto; as demais são intenção futura.
_Evitar_: Espaço, local
