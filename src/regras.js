// ============================================================
// Regras da loja no servidor: preços, frete, Pix, parcelas,
// cupons, estoque e validações. O servidor RECALCULA tudo —
// nunca confia no total que o cliente (navegador) manda.
// Pagamento é SIMULADO: nenhum gateway real é chamado.
// ============================================================

export const FRETE_GRATIS_A_PARTIR_DE = 299;
export const DESCONTO_PIX = 0.05; // 5% OFF no Pix
export const PARCELA_MINIMA = 20;
export const MAX_PARCELAS = 10;

export const OPCOES_FRETE = [
  { id: "padrao", nome: "Entrega padrão", prazo: "5 a 8 dias úteis", diasMin: 5, diasMax: 8, valor: 19.9 },
  { id: "expresso", nome: "Entrega expressa", prazo: "2 a 3 dias úteis", diasMin: 2, diasMax: 3, valor: 34.9 },
  { id: "retirada", nome: "Retirar na loja", prazo: "Pronto em 1 dia útil", diasMin: 1, diasMax: 1, valor: 0 },
];

// Fluxo do pedido (rastreio). Os 5 status originais continuam
// válidos — "preparando" e "saiu_para_entrega" entraram no meio,
// então pedido antigo (recebido/pago/enviado/entregue/cancelado)
// segue compatível.
export const STATUS_PEDIDO = [
  "recebido", "pago", "preparando", "enviado",
  "saiu_para_entrega", "entregue", "cancelado",
];
const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

const arredondar = (valor) => Math.round(valor * 100) / 100;
export const soDigitos = (texto = "") => String(texto).replace(/\D/g, "");
export const emailValido = (v = "") =>
  typeof v === "string" && v.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

// Objeto "de verdade" (não null, não array) — corpo JSON pode vir qualquer coisa
export const ehObjeto = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// E-mail normalizado pra comparar/guardar: sem espaços, minúsculo
// (" Ana@Exemplo.COM " e "ana@exemplo.com" são a mesma conta).
export const normalizarEmail = (v) =>
  typeof v === "string" ? v.trim().toLowerCase() : "";
const numeroFinito = (v) => typeof v === "number" && Number.isFinite(v);

// Categoria vira slug: "Roupas Novas"/"Tênis" -> "roupas-novas"/"tenis"
// (assim o filtro ?categoria= acha a categoria do mesmo jeito que foi criada)
export const slugCategoria = (v) =>
  String(v ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// Data ISO de verdade (AAAA-MM-DD): rejeita "lixo" e "2027-02-30"
export const dataISOValida = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [ano, mes, dia] = v.split("-").map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
};

// Data/hora ISO de verdade (AAAA-MM-DD ou ISO completo com hora):
// rejeita "lixo", "2027-02-30" e texto solto tipo "19/12/2026".
export const dataHoraISOValida = (v) => {
  if (typeof v !== "string") return false;
  const m = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(v.trim());
  return Boolean(m) && dataISOValida(m[1]) && Number.isFinite(Date.parse(v.trim()));
};

// Datas: soma dias úteis (pula sábado e domingo)
export const somarDiasUteis = (dias, base = new Date()) => {
  const data = new Date(base);
  let restantes = dias;
  while (restantes > 0) {
    data.setDate(data.getDate() + 1);
    if (data.getDay() !== 0 && data.getDay() !== 6) restantes--;
  }
  return data;
};
export const formatarData = (data) =>
  data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

// Parcelas válidas: 1x a 10x sem juros, parcela mínima de R$ 20
export const parcelasValidas = (total) => {
  const validas = [];
  for (let n = 1; n <= MAX_PARCELAS; n++) {
    if (n === 1 || total / n >= PARCELA_MINIMA) validas.push(n);
  }
  return validas;
};

// ---------- Cupons ----------
// Devolve { cupom } se válido, ou { erro } com mensagem amigável.
// Defensivo com cupom antigo/editado à mão no db.json: validade
// inválida ou mínimo texto não podem virar "sem validade"/crash.
export const validarCupom = (banco, codigoBruto, subtotal) => {
  const codigo = String(codigoBruto ?? "").trim().toUpperCase();
  if (!codigo) return { cupom: null };
  const cupom = banco.cupons.find((c) => c.codigo === codigo);
  if (!cupom) return { erro: `Cupom ${codigo} não existe.` };
  if (!cupom.ativo) return { erro: `Cupom ${codigo} está desativado.` };
  if (!(numeroFinito(cupom.descontoPct) && cupom.descontoPct > 0 && cupom.descontoPct <= 90)) {
    return { erro: `Cupom ${codigo} está com desconto inválido. Fale com a loja.` };
  }
  if (cupom.validade) {
    if (!dataISOValida(cupom.validade)) {
      return { erro: `Cupom ${codigo} está com validade inválida. Fale com a loja.` };
    }
    if (new Date(`${cupom.validade}T23:59:59`) < new Date()) {
      return { erro: `Cupom ${codigo} venceu em ${formatarData(new Date(`${cupom.validade}T12:00:00`))}.` };
    }
  }
  if (cupom.minimo !== null && cupom.minimo !== undefined && cupom.minimo !== "") {
    const minimo = Number(cupom.minimo);
    if (!Number.isFinite(minimo) || minimo < 0) {
      return { erro: `Cupom ${codigo} está com valor mínimo inválido. Fale com a loja.` };
    }
    if (minimo > 0 && subtotal < minimo) {
      return { erro: `Cupom ${codigo} vale em compras a partir de R$ ${minimo.toFixed(2).replace(".", ",")}.` };
    }
  }
  return { cupom };
};

// Valida os dados de criar/editar cupom no ADM.
// Devolve { erros, dados } — só aplique `dados` se erros estiver vazio
// (editar cupom é atômico: campo inválido não muda os outros).
export const validarDadosCupom = (corpo, { parcial = false } = {}) => {
  const erros = [];
  const dados = {};
  if (!ehObjeto(corpo)) return { erros: ["Envie os dados do cupom em JSON."], dados };
  if (!parcial) {
    const codigo = typeof corpo.codigo === "string" ? corpo.codigo.trim().toUpperCase() : "";
    if (!/^[A-Z0-9_-]{3,30}$/.test(codigo)) {
      erros.push("Código do cupom: 3 a 30 letras/números, sem espaços.");
    } else dados.codigo = codigo;
  }
  if (!parcial || corpo.descontoPct !== undefined) {
    if (!(Number.isInteger(corpo.descontoPct) && corpo.descontoPct >= 1 && corpo.descontoPct <= 90)) {
      erros.push("Desconto precisa ser um número inteiro de 1% a 90%.");
    } else dados.descontoPct = corpo.descontoPct;
  }
  if (corpo.ativo !== undefined) {
    if (typeof corpo.ativo !== "boolean") erros.push("Ativo precisa ser true ou false.");
    else dados.ativo = corpo.ativo;
  } else if (!parcial) dados.ativo = true;
  if (corpo.validade !== undefined) {
    if (corpo.validade === null || corpo.validade === "") dados.validade = null;
    else if (!dataISOValida(corpo.validade)) erros.push("Validade precisa ser uma data válida (AAAA-MM-DD) ou vazia.");
    else dados.validade = corpo.validade;
  } else if (!parcial) dados.validade = null;
  if (corpo.minimo !== undefined) {
    if (corpo.minimo === null || corpo.minimo === "" || corpo.minimo === 0) dados.minimo = null;
    else if (!(numeroFinito(corpo.minimo) && corpo.minimo > 0 && corpo.minimo <= 1_000_000)) {
      erros.push("Compra mínima precisa ser um valor maior que zero (ou vazia).");
    } else dados.minimo = arredondar(corpo.minimo);
  } else if (!parcial) dados.minimo = null;
  return { erros, dados };
};

// ---------- Pedido ----------
// Valida e monta o pedido recalculando tudo a partir do banco.
// Devolve { pedido } ou { erro, status }.
export const montarPedido = (banco, corpo) => {
  if (!ehObjeto(corpo)) return { erro: "Envie o pedido em JSON.", status: 400 };
  const { itens, cupom: codigoCupom } = corpo;
  const dados = corpo.dados ?? {};
  const entrega = corpo.entrega ?? {};
  const pagamento = corpo.pagamento ?? {};
  if (!ehObjeto(dados) || !ehObjeto(entrega) || !ehObjeto(pagamento)) {
    return { erro: "Dados, entrega e pagamento precisam ser objetos.", status: 400 };
  }

  if (!Array.isArray(itens) || itens.length === 0 || itens.length > 100) {
    return { erro: "O pedido precisa de pelo menos um item (máx. 100 linhas).", status: 400 };
  }
  if (typeof dados.nome !== "string" || !dados.nome.trim() || dados.nome.trim().length > 120
      || !emailValido(dados.email)) {
    return { erro: "Informe nome completo e um e-mail válido.", status: 400 };
  }
  for (const campo of ["telefone", "cpf"]) {
    const valor = dados[campo];
    if (valor !== undefined && valor !== null && valor !== ""
        && (typeof valor !== "string" || valor.length > 30)) {
      return { erro: `Campo ${campo} inválido.`, status: 400 };
    }
  }
  if (dados.telefone && ![10, 11, 12, 13].includes(soDigitos(dados.telefone).length)) {
    return { erro: "Telefone inválido: informe com DDD.", status: 400 };
  }
  if (dados.cpf && soDigitos(dados.cpf).length !== 11) {
    return { erro: "CPF inválido: precisa de 11 números.", status: 400 };
  }

  // Frete: id desconhecido é erro (não cai calado no padrão)
  const opcaoFrete = entrega.freteId === undefined
    ? OPCOES_FRETE[0]
    : OPCOES_FRETE.find((o) => o.id === entrega.freteId);
  if (!opcaoFrete) return { erro: "Opção de frete inválida.", status: 400 };
  const camposEntrega = ["cep", "endereco", "numero", "complemento", "bairro", "cidade", "uf"];
  for (const campo of camposEntrega) {
    const valor = entrega[campo];
    if (valor !== undefined && valor !== null
        && (typeof valor !== "string" || valor.length > 200)) {
      return { erro: `Campo de entrega ${campo} inválido.`, status: 400 };
    }
  }
  if (opcaoFrete.id !== "retirada") {
    const obrigatorios = ["cep", "endereco", "numero", "bairro", "cidade", "uf"];
    if (obrigatorios.some((campo) => !String(entrega[campo] ?? "").trim())) {
      return { erro: "Preencha o endereço de entrega completo.", status: 400 };
    }
    if (soDigitos(entrega.cep).length !== 8) {
      return { erro: "CEP inválido: precisa de 8 números.", status: 400 };
    }
    if (!UFS.includes(String(entrega.uf).trim().toUpperCase())) {
      return { erro: "UF inválida.", status: 400 };
    }
  }
  if (!["pix", "cartao", "boleto"].includes(pagamento.tipo)) {
    return { erro: "Forma de pagamento inválida (pix, cartao ou boleto).", status: 400 };
  }
  for (const campo of ["bandeira", "finalCartao"]) {
    const valor = pagamento[campo];
    if (valor !== undefined && valor !== null && typeof valor !== "string") {
      return { erro: `Campo ${campo} inválido.`, status: 400 };
    }
  }

  // Agrupa o mesmo produto+tamanho repetido: sem isso, 2 linhas de
  // 2 un. furavam o estoque de 2 (cada uma passava sozinha).
  const agrupados = new Map();
  for (const item of itens) {
    if (!ehObjeto(item)) return { erro: "Item do pedido inválido.", status: 400 };
    if (!Number.isInteger(item.id) || item.id < 1 || typeof item.tamanho !== "string") {
      return { erro: "Item do pedido inválido (id e tamanho).", status: 400 };
    }
    if (!Number.isInteger(item.quantidade) || item.quantidade < 1 || item.quantidade > 50) {
      return { erro: "Quantidade inválida: de 1 a 50 por item.", status: 400 };
    }
    const chave = `${item.id}|${item.tamanho}`;
    const atual = agrupados.get(chave) ?? { id: item.id, tamanho: item.tamanho, quantidade: 0 };
    atual.quantidade += item.quantidade;
    if (atual.quantidade > 50) {
      return { erro: "Quantidade inválida: de 1 a 50 por item.", status: 400 };
    }
    agrupados.set(chave, atual);
  }

  // Itens: confere produto, tamanho, quantidade e ESTOQUE
  const itensDetalhados = [];
  for (const item of agrupados.values()) {
    const produto = banco.produtos.find((p) => p.id === item.id);
    if (!produto) return { erro: `Produto ${item.id} não existe.`, status: 400 };
    if (!Array.isArray(produto.tamanhos) || !produto.tamanhos.includes(item.tamanho)) {
      return { erro: `${produto.nome} não tem o tamanho ${item.tamanho}.`, status: 400 };
    }
    if (!(numeroFinito(produto.preco) && produto.preco > 0)) {
      return { erro: `${produto.nome} está indisponível no momento.`, status: 409 };
    }
    const estoque = produto.estoque?.[item.tamanho] ?? 0;
    if (estoque < item.quantidade) {
      return {
        erro: estoque === 0
          ? `${produto.nome} (tam. ${item.tamanho}) está esgotado.`
          : `Só restam ${estoque} un. de ${produto.nome} (tam. ${item.tamanho}).`,
        status: 409,
      };
    }
    itensDetalhados.push({
      id: produto.id,
      nome: produto.nome,
      categoria: produto.categoria,
      imagem: produto.imagem,
      tamanho: item.tamanho,
      quantidade: item.quantidade,
      precoUnitario: produto.preco,
      produto: { id: produto.id, nome: produto.nome, preco: produto.preco, imagem: produto.imagem, categoria: produto.categoria },
    });
  }

  // Recálculo completo (nunca confiar nos valores do cliente)
  const subtotal = arredondar(
    itensDetalhados.reduce((soma, i) => soma + i.precoUnitario * i.quantidade, 0)
  );
  const { cupom, erro: erroCupom } = validarCupom(banco, codigoCupom, subtotal);
  if (erroCupom) return { erro: erroCupom, status: 400 };
  const desconto = cupom ? arredondar(subtotal * (cupom.descontoPct / 100)) : 0;
  const base = subtotal - desconto;
  const frete = opcaoFrete.id === "padrao" && base >= FRETE_GRATIS_A_PARTIR_DE ? 0 : opcaoFrete.valor;
  const descontoPix = pagamento.tipo === "pix" ? arredondar(base * DESCONTO_PIX) : 0;
  const total = arredondar(base - descontoPix + frete);

  let parcelas = 1;
  if (pagamento.tipo === "cartao") {
    parcelas = pagamento.parcelas ?? 1;
    if (!Number.isInteger(parcelas) || !parcelasValidas(total).includes(parcelas)) {
      return {
        erro: `Parcelamento inválido: escolha de 1x a ${parcelasValidas(total).at(-1)}x (parcela mínima de R$ ${PARCELA_MINIMA}).`,
        status: 400,
      };
    }
  }

  const numero = `NORDZ-${Math.floor(100000 + Math.random() * 900000)}`;
  const agora = new Date();
  const criadoEm = agora.toISOString();
  // Previsão = último dia do prazo (diasMax úteis a partir da compra);
  // o texto prazoEntrega usa a MESMA data, pra não divergirem.
  const previsao = somarDiasUteis(opcaoFrete.diasMax, agora);
  const pedido = {
    numero,
    status: "recebido",
    criadoEm,
    atualizadoEm: criadoEm,
    historicoStatus: [{ status: "recebido", em: criadoEm }],
    codigoRastreio: null,
    itens: itensDetalhados,
    cupomAplicado: cupom?.codigo ?? null,
    dados: {
      nome: dados.nome.trim(),
      email: dados.email.trim(),
      telefone: typeof dados.telefone === "string" ? dados.telefone.trim() : "",
      cpf: typeof dados.cpf === "string" ? dados.cpf.trim() : "",
    },
    // Só os campos conhecidos da entrega (nada de campo extra guardado)
    entrega: {
      cep: String(entrega.cep ?? "").trim(),
      endereco: String(entrega.endereco ?? "").trim(),
      numero: String(entrega.numero ?? "").trim(),
      complemento: String(entrega.complemento ?? "").trim(),
      bairro: String(entrega.bairro ?? "").trim(),
      cidade: String(entrega.cidade ?? "").trim(),
      uf: String(entrega.uf ?? "").trim().toUpperCase(),
      freteId: opcaoFrete.id,
    },
    pagamento: {
      tipo: pagamento.tipo,
      parcelas,
      bandeira: pagamento.tipo === "cartao" && pagamento.bandeira
        ? pagamento.bandeira.trim().slice(0, 30) : null,
      // Nunca guarda número de cartão inteiro: só os últimos 4 dígitos
      finalCartao: pagamento.tipo === "cartao" && pagamento.finalCartao
        ? soDigitos(pagamento.finalCartao).slice(-4) || null : null,
    },
    subtotal,
    desconto,
    descontoPix,
    frete,
    total,
    codigoPix: pagamento.tipo === "pix" ? codigoPixSimulado(numero, total) : null,
    codigoBoleto: pagamento.tipo === "boleto" ? codigoBoletoSimulado(numero) : null,
    vencimentoBoleto: pagamento.tipo === "boleto" ? formatarData(somarDiasUteis(2)) : null,
    prazoEntrega: `${opcaoFrete.nome} · ${opcaoFrete.prazo} (até ${formatarData(previsao)})`,
    previsaoEntrega: previsao.toISOString(),
    estoqueBaixado: true,
  };
  return { pedido };
};

// Baixa/devolve o estoque dos itens de um pedido
export const movimentarEstoque = (banco, pedido, direcao) => {
  // direcao: -1 baixa (vendeu), +1 devolve (cancelou)
  for (const item of pedido.itens ?? []) {
    const produto = banco.produtos.find((p) => p.id === item.id);
    if (!produto) continue;
    produto.estoque = ehObjeto(produto.estoque) ? produto.estoque : {};
    produto.estoque[item.tamanho] =
      Math.max(0, (produto.estoque[item.tamanho] ?? 0) + direcao * item.quantidade);
  }
};

// ---------- Rastreio de entrega ----------
// Etapas da linha do tempo do cliente. Retirada na loja tem fluxo
// mais curto: "enviado" vira "Pronto para retirar" (e um eventual
// "saiu_para_entrega" conta como essa etapa) e "entregue" vira
// "Retirado". Cancelado não é etapa do fluxo: entra no fim, depois
// das etapas até onde o pedido chegou.
const ETAPAS_ENTREGA = [
  { status: "recebido", titulo: "Pedido recebido", descricao: "Recebemos seu pedido e ele já está na nossa fila." },
  { status: "pago", titulo: "Pagamento confirmado", descricao: "Pagamento aprovado. Agora é com a gente." },
  { status: "preparando", titulo: "Preparando seu pedido", descricao: "Estamos separando e embalando suas peças." },
  { status: "enviado", titulo: "Enviado", descricao: "Seu pedido saiu da loja e está a caminho." },
  { status: "saiu_para_entrega", titulo: "Saiu para entrega", descricao: "O entregador está a caminho do seu endereço." },
  { status: "entregue", titulo: "Entregue", descricao: "Pedido entregue. Obrigado pela compra!" },
];
const ETAPAS_RETIRADA = ETAPAS_ENTREGA
  .filter((e) => e.status !== "saiu_para_entrega")
  .map((e) => {
    if (e.status === "enviado") {
      return { ...e, titulo: "Pronto para retirar", descricao: "Seu pedido está pronto. É só retirar na loja." };
    }
    if (e.status === "entregue") {
      return { ...e, titulo: "Retirado", descricao: "Pedido retirado na loja. Obrigado pela compra!" };
    }
    return e;
  });
const ETAPA_CANCELADO = {
  status: "cancelado",
  titulo: "Pedido cancelado",
  descricao: "Este pedido foi cancelado.",
};

// Histórico saneado: só entradas { status conhecido, em ISO válido }
export const historicoValido = (pedido) =>
  (Array.isArray(pedido?.historicoStatus) ? pedido.historicoStatus : [])
    .filter((h) => ehObjeto(h) && STATUS_PEDIDO.includes(h.status) && dataHoraISOValida(h.em))
    .map((h) => ({ status: h.status, em: h.em }));

const textoOuNull = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
const dataOuNull = (v) => (dataHoraISOValida(v) ? v.trim() : null);

// Monta a resposta pública do rastreio (sem dados pessoais: nada de
// nome, e-mail, telefone, CPF ou endereço — só cidade/UF da entrega).
// Defensivo com pedido antigo sem historicoStatus/codigoRastreio/
// previsaoEntrega: etapa concluída sem registro vai com em=null e a
// etapa "recebido" cai pra criadoEm.
export const montarRastreio = (pedido) => {
  const status = STATUS_PEDIDO.includes(pedido?.status) ? pedido.status : "recebido";
  const criadoEm = dataOuNull(pedido?.criadoEm);
  const atualizadoEm = dataOuNull(pedido?.atualizadoEm) ?? criadoEm;
  const entregaBruta = ehObjeto(pedido?.entrega) ? pedido.entrega : {};
  const retirada = entregaBruta.freteId === "retirada";
  const sequencia = retirada ? ETAPAS_RETIRADA : ETAPAS_ENTREGA;
  // Na retirada, "saiu_para_entrega" é a etapa "enviado" (pronto)
  const etapaDe = (s) => (retirada && s === "saiu_para_entrega" ? "enviado" : s);

  const historico = historicoValido(pedido);
  // Pedido antigo sem registro de "recebido": a criação é o registro
  if (criadoEm && !historico.some((h) => h.status === "recebido")) {
    historico.unshift({ status: "recebido", em: criadoEm });
  }
  // Data de cada etapa = última ocorrência dela no histórico
  const emPorEtapa = new Map();
  for (const h of historico) emPorEtapa.set(etapaDe(h.status), h.em);
  const emDaEtapa = (s) => emPorEtapa.get(s) ?? (s === "recebido" ? criadoEm : null);

  let etapas;
  let statusRotulo;
  if (status === "cancelado") {
    // Só até onde chegou (pelo histórico; no mínimo "recebido")
    let maiorIndice = 0;
    for (const h of historico) {
      const indice = sequencia.findIndex((e) => e.status === etapaDe(h.status));
      if (indice > maiorIndice) maiorIndice = indice;
    }
    etapas = sequencia.slice(0, maiorIndice + 1).map((e) => ({
      ...e, em: emDaEtapa(e.status), estado: "concluida",
    }));
    etapas.push({ ...ETAPA_CANCELADO, em: emPorEtapa.get("cancelado") ?? null, estado: "atual" });
    statusRotulo = "Cancelado";
  } else {
    const indiceAtual = sequencia.findIndex((e) => e.status === etapaDe(status));
    etapas = sequencia.map((e, i) => ({
      ...e,
      em: emDaEtapa(e.status),
      estado: i < indiceAtual ? "concluida" : i === indiceAtual ? "atual" : "pendente",
    }));
    statusRotulo = sequencia[indiceAtual].titulo;
  }

  const opcaoFrete = OPCOES_FRETE.find((o) => o.id === entregaBruta.freteId);
  return {
    numero: pedido.numero,
    status,
    statusRotulo,
    criadoEm,
    atualizadoEm,
    etapas,
    historico,
    itens: (Array.isArray(pedido.itens) ? pedido.itens : []).filter(ehObjeto).map((i) => ({
      nome: textoOuNull(i.nome) ?? "Produto",
      tamanho: textoOuNull(i.tamanho),
      quantidade: Number.isInteger(i.quantidade) && i.quantidade > 0 ? i.quantidade : 1,
      imagem: textoOuNull(i.imagem),
    })),
    total: typeof pedido.total === "number" && Number.isFinite(pedido.total) ? pedido.total : null,
    pagamento: {
      tipo: textoOuNull(pedido.pagamento?.tipo),
      parcelas: Number.isInteger(pedido.pagamento?.parcelas) && pedido.pagamento.parcelas > 0
        ? pedido.pagamento.parcelas : 1,
    },
    entrega: {
      freteId: textoOuNull(entregaBruta.freteId),
      nome: opcaoFrete?.nome ?? null,
      prazo: opcaoFrete?.prazo ?? null,
      cidade: textoOuNull(entregaBruta.cidade),
      uf: textoOuNull(entregaBruta.uf)?.toUpperCase() ?? null,
    },
    prazoEntrega: textoOuNull(pedido.prazoEntrega),
    previsaoEntrega: dataOuNull(pedido.previsaoEntrega),
    codigoRastreio: textoOuNull(pedido.codigoRastreio),
  };
};

// Prova de identidade do rastreio: e-mail da compra (sem diferenciar
// maiúsculas) OU telefone da compra (só dígitos, com ou sem o 55).
export const contatoConfere = (pedido, contato) => {
  if (typeof contato !== "string") return false;
  const informado = contato.trim();
  if (!informado || informado.length > 254) return false;
  const dados = ehObjeto(pedido?.dados) ? pedido.dados : {};
  if (informado.includes("@")) {
    return typeof dados.email === "string" && dados.email.trim() !== ""
      && informado.toLowerCase() === dados.email.trim().toLowerCase();
  }
  // Telefone: tira o 55 do país só quando sobra DDD+número (10/11
  // dígitos) — DDD 55 de verdade não é confundido com código do país.
  const normalizarFone = (v) => {
    const digitos = soDigitos(v ?? "");
    return (digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")
      ? digitos.slice(2)
      : digitos;
  };
  const foneInformado = normalizarFone(informado);
  const foneCompra = normalizarFone(dados.telefone);
  return (foneInformado.length === 10 || foneInformado.length === 11)
    && foneCompra !== "" && foneInformado === foneCompra;
};

// Códigos simulados de Pix/boleto (não pagam nada de verdade)
export const codigoPixSimulado = (numero, total) =>
  `00020126580014BR.GOV.BCB.PIX0136nordz-simulacao-${numero.toLowerCase()}52040000530398654${total.toFixed(2).length}${total.toFixed(2)}5802BR5913NORDZ LOJA6009SAO PAULO62070503***6304SIMU`;

export const codigoBoletoSimulado = (numero) => {
  const base = soDigitos(numero).padStart(6, "0");
  return `34191.79001 01043.510047 91020.150008 1 ${base}0000000000`;
};

// ---------- Fotos do produto ----------
// Produto tem `imagens` (galeria, máx. 8; a primeira é a capa) e
// `imagem` sincronizada com a capa (imagens[0] ou "") — sacola,
// pedido e busca continuam usando `imagem` sem saber da galeria.
// Produto antigo só com `imagem` vira imagens=[imagem].
export const MAX_FOTOS = 8;

// Uma foto válida: URL http/https ou upload do ADM (/uploads/...),
// sem ".." e com até 2048 caracteres (mesma regra de sempre).
export const fotoProdutoValida = (valor) =>
  typeof valor === "string" && valor.length <= 2048
  && /^(https?:\/\/[^\s"'<>]+|\/uploads\/[A-Za-z0-9][A-Za-z0-9._-]*)$/.test(valor.trim())
  && !valor.includes("..");

// Lista de fotos saneada: só fotos válidas (aparadas), sem duplicar,
// no máximo MAX_FOTOS, na ordem recebida (a primeira é a capa).
export const sanearImagens = (lista) => {
  const imagens = [];
  for (const item of Array.isArray(lista) ? lista : []) {
    if (!fotoProdutoValida(item)) continue;
    const foto = item.trim();
    if (!imagens.includes(foto)) imagens.push(foto);
    if (imagens.length >= MAX_FOTOS) break;
  }
  return imagens;
};

// Galeria de um produto guardado: `imagens` quando existe; senão o
// legado só com `imagem` vira galeria de uma foto.
const imagensGuardadas = (produto) =>
  Array.isArray(produto?.imagens)
    ? sanearImagens(produto.imagens)
    : sanearImagens([produto?.imagem]);

// ---------- Validação de produto (ADM) ----------
// parcial=true (editar): campo ausente/null = "não mexe"; mas campo
// presente precisa ser válido — "" em nome/preço/categoria é erro,
// não apaga o valor (antes PATCH {preco:""} zerava o preço).
export const validarProduto = (corpo, { parcial = false, existente = {} } = {}) => {
  if (!ehObjeto(corpo)) return ["Envie os dados do produto em JSON."];
  const erros = [];
  const tem = (campo) => corpo[campo] !== undefined && corpo[campo] !== null;
  const precoValido = (v) => numeroFinito(v) && arredondar(v) >= 0.01 && v <= 1_000_000;

  if (!parcial || tem("nome")) {
    if (typeof corpo.nome !== "string" || !corpo.nome.trim() || corpo.nome.trim().length > 200) {
      erros.push("Nome é obrigatório (texto de até 200 caracteres).");
    }
  }
  if (!parcial || tem("categoria")) {
    if (typeof corpo.categoria !== "string" || !slugCategoria(corpo.categoria)
        || slugCategoria(corpo.categoria).length > 50) {
      erros.push("Categoria é obrigatória (ex.: jaquetas, moletons).");
    }
  }
  if (!parcial || tem("preco")) {
    if (!precoValido(corpo.preco)) erros.push("Preço precisa ser um número a partir de R$ 0,01.");
  }
  // Preço antigo tem que ser MAIOR que o preço final (senão o "desconto" é falso)
  const precoFinal = tem("preco") && numeroFinito(corpo.preco) ? arredondar(corpo.preco) : existente.preco;
  if (tem("precoAntigo") && corpo.precoAntigo !== "") {
    if (!precoValido(corpo.precoAntigo)) {
      erros.push("Preço antigo precisa ser um número a partir de R$ 0,01 (ou vazio).");
    } else if (numeroFinito(precoFinal) && arredondar(corpo.precoAntigo) <= precoFinal) {
      erros.push("Preço antigo precisa ser maior que o preço atual (ou vazio).");
    }
  } else if (parcial && tem("preco") && numeroFinito(precoFinal)
             && numeroFinito(existente.precoAntigo) && existente.precoAntigo <= precoFinal) {
    erros.push("Preço novo ficou maior/igual ao preço antigo: ajuste ou apague o preço antigo.");
  }
  if (!parcial || tem("tamanhos")) {
    const tamanhos = corpo.tamanhos;
    if (!Array.isArray(tamanhos) || tamanhos.length === 0 || tamanhos.length > 30
        || tamanhos.some((t) => typeof t !== "string" || !t.trim() || t.trim().length > 20)) {
      erros.push("Informe de 1 a 30 tamanhos (textos curtos, ex.: P, M, G).");
    }
  }
  if (tem("imagem") && corpo.imagem !== "") {
    if (!fotoProdutoValida(corpo.imagem)) {
      erros.push("Imagem precisa ser uma URL (http/https) ou upload do ADM.");
    }
  }
  // Galeria: array de até MAX_FOTOS fotos válidas (vazia pode —
  // produto sem foto). Item inválido ou foto demais é erro, não
  // descarte calado: o ADM precisa saber que não salvou como mandou.
  if (tem("imagens")) {
    if (!Array.isArray(corpo.imagens)) {
      erros.push("Fotos (imagens) precisam ser uma lista de URLs/uploads.");
    } else if (corpo.imagens.length > MAX_FOTOS) {
      erros.push(`Produto pode ter no máximo ${MAX_FOTOS} fotos.`);
    } else if (corpo.imagens.some((foto) => !fotoProdutoValida(foto))) {
      erros.push("Cada foto precisa ser uma URL (http/https) ou upload do ADM.");
    }
  }
  if (tem("descricao") && (typeof corpo.descricao !== "string" || corpo.descricao.length > 2000)) {
    erros.push("Descrição precisa ser texto de até 2000 caracteres.");
  }
  if (tem("avaliacao") && corpo.avaliacao !== "") {
    if (!numeroFinito(corpo.avaliacao) || corpo.avaliacao < 0 || corpo.avaliacao > 5) {
      erros.push("Avaliação vai de 0 a 5.");
    }
  }
  if (tem("novo") && typeof corpo.novo !== "boolean") {
    erros.push("Campo novo precisa ser true ou false.");
  }
  if (corpo.estoque !== undefined) {
    if (!ehObjeto(corpo.estoque)) {
      erros.push("Estoque precisa ser um objeto { tamanho: quantidade }.");
    } else if (Object.entries(corpo.estoque).some(
      ([t, q]) => !t.trim() || t.length > 20 || !Number.isInteger(q) || q < 0 || q > 1_000_000)) {
      erros.push("Estoque: quantidades precisam ser números inteiros de 0 a 1.000.000.");
    }
  }
  return erros;
};

// Normaliza o produto vindo do ADM antes de salvar
export const normalizarProduto = (corpo, existente = {}) => {
  // Tamanhos sem duplicar ("M", "m", " M " viram um "M" só)
  const vistos = new Set();
  const tamanhos = [];
  for (const t of corpo.tamanhos ?? existente.tamanhos ?? []) {
    const tamanho = String(t).trim();
    if (!tamanho || vistos.has(tamanho.toLowerCase())) continue;
    vistos.add(tamanho.toLowerCase());
    tamanhos.push(tamanho);
  }
  // Estoque: tamanho removido da lista NÃO perde o estoque guardado
  // (cancelar pedido devolve pra ele; re-adicionar o tamanho recupera).
  // Valor explícito no corpo sempre ganha; zero fora da lista é descartado
  // pra não inflar o "tamanhos esgotados" do ADM.
  const estoque = {};
  const guardar = (tamanho, qtd) => {
    if (Number.isInteger(qtd) && qtd >= 0) estoque[tamanho] = qtd;
  };
  for (const [t, q] of Object.entries(ehObjeto(existente.estoque) ? existente.estoque : {})) guardar(t, q);
  for (const [t, q] of Object.entries(ehObjeto(corpo.estoque) ? corpo.estoque : {})) guardar(t, q);
  for (const t of tamanhos) if (!(t in estoque)) estoque[t] = 0;
  for (const t of Object.keys(estoque)) {
    if (!tamanhos.includes(t) && estoque[t] === 0) delete estoque[t];
  }
  // Fotos: `imagens` do corpo manda (inclusive vazia = sem foto);
  // senão `imagem` do corpo vira a capa mantendo o resto da galeria
  // guardada (cliente antigo que só conhece `imagem` não apaga as
  // outras fotos; "" limpa tudo); senão fica a galeria guardada
  // (legado só com `imagem` vira [imagem]). Sem duplicar, capa
  // primeiro, e `imagem` sai sincronizada com a capa.
  let imagens;
  if (Array.isArray(corpo.imagens)) {
    imagens = sanearImagens(corpo.imagens);
    // `imagem` junto da galeria é a capa pedida: vai pra frente
    // (ou entra na frente, se ainda não estava na lista).
    if (fotoProdutoValida(corpo.imagem)) {
      const capa = corpo.imagem.trim();
      imagens = [capa, ...imagens.filter((foto) => foto !== capa)].slice(0, MAX_FOTOS);
    }
  } else if (corpo.imagem !== undefined && corpo.imagem !== null) {
    imagens = fotoProdutoValida(corpo.imagem)
      ? [corpo.imagem.trim(),
         ...imagensGuardadas(existente).filter((foto) => foto !== corpo.imagem.trim())]
          .slice(0, MAX_FOTOS)
      : [];
  } else {
    imagens = imagensGuardadas(existente);
  }
  return {
    ...existente,
    nome: String(corpo.nome ?? existente.nome ?? "").trim(),
    categoria: slugCategoria(corpo.categoria ?? existente.categoria ?? ""),
    preco: arredondar(Number(corpo.preco ?? existente.preco)),
    precoAntigo: corpo.precoAntigo === null || corpo.precoAntigo === ""
      ? null
      : corpo.precoAntigo !== undefined
        ? arredondar(Number(corpo.precoAntigo))
        : (existente.precoAntigo ?? null),
    descricao: String(corpo.descricao ?? existente.descricao ?? "").trim(),
    tamanhos,
    estoque,
    imagens,
    imagem: imagens[0] ?? "",
    avaliacao: numeroFinito(corpo.avaliacao)
      ? Math.min(5, Math.max(0, corpo.avaliacao))
      : (existente.avaliacao ?? 5),
    avaliacoes: existente.avaliacoes ?? 0,
    novo: corpo.novo !== undefined ? Boolean(corpo.novo) : Boolean(existente.novo),
  };
};

// ---------- Conta do cliente ----------
// Validação do cadastro. Devolve { erros, dados } — só use `dados`
// se erros estiver vazio. A senha NÃO é aparada (espaço faz parte
// dela); o teto de 128 evita gastar CPU de hash com texto gigante.
// Pergunta de segurança é obrigatória em conta nova (recuperação
// de senha): a pergunta fica em texto (é mostrada na recuperação),
// a resposta NUNCA — só o hash scrypt da resposta normalizada.
export const SENHA_MINIMA = 6;
export const SENHA_MAXIMA = 128;

// Resposta de segurança comparável: sem espaços nas pontas, sem
// maiúsculas, sem acento e com espaços internos colapsados —
// " São  Paulo ", "sao paulo" e "SÃO PAULO" são a mesma resposta.
export const normalizarRespostaSeguranca = (v) =>
  typeof v === "string"
    ? v.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .trim().toLowerCase().replace(/\s+/g, " ")
    : "";

// Mesma regra de senha do cadastro, reutilizada na redefinição.
// Devolve a mensagem de erro ou null se a senha serve.
export const erroNovaSenha = (senha) => {
  if (typeof senha !== "string" || senha.length < SENHA_MINIMA) {
    return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  }
  if (senha.length > SENHA_MAXIMA) {
    return `A senha pode ter no máximo ${SENHA_MAXIMA} caracteres.`;
  }
  return null;
};

export const validarCadastro = (corpo) => {
  if (!ehObjeto(corpo)) {
    return { erros: ["Envie nome, e-mail, senha e pergunta de segurança em JSON."], dados: {} };
  }
  const erros = [];
  const nome = typeof corpo.nome === "string" ? corpo.nome.trim() : "";
  if (!nome || nome.length > 120) {
    erros.push("Informe seu nome (até 120 caracteres).");
  }
  const email = normalizarEmail(corpo.email);
  if (!emailValido(email)) erros.push("Digite um e-mail válido.");
  const senha = typeof corpo.senha === "string" ? corpo.senha : "";
  const erroSenha = erroNovaSenha(senha);
  if (erroSenha) erros.push(erroSenha);
  const perguntaSeguranca = typeof corpo.perguntaSeguranca === "string"
    ? corpo.perguntaSeguranca.trim() : "";
  if (perguntaSeguranca.length < 3 || perguntaSeguranca.length > 120) {
    erros.push("Escolha uma pergunta de segurança (de 3 a 120 caracteres).");
  }
  const respostaSeguranca = normalizarRespostaSeguranca(corpo.respostaSeguranca);
  if (respostaSeguranca.length < 3 || respostaSeguranca.length > 200) {
    erros.push("A resposta da pergunta de segurança precisa ter pelo menos 3 caracteres.");
  }
  return { erros, dados: { nome, email, senha, perguntaSeguranca, respostaSeguranca } };
};

// Conta tem recuperação por pergunta? (pergunta + hash da resposta
// no formato certo). Conta antiga, de antes da pergunta, não tem —
// pra ela o ADM gera um código temporário de redefinição.
export const temPerguntaSeguranca = (usuario) =>
  ehObjeto(usuario)
  && typeof usuario.perguntaSeguranca === "string"
  && usuario.perguntaSeguranca.trim().length >= 3
  && usuario.perguntaSeguranca.trim().length <= 120
  && hashSenhaValido(usuario.respostaSegurancaHash);

// O que pode sair na API: nunca senha pura nem hash (nem o da
// resposta de segurança nem o do código de redefinição).
export const usuarioPublico = (usuario) => ({
  id: usuario.id,
  nome: usuario.nome,
  email: normalizarEmail(usuario.email),
  temPerguntaSeguranca: temPerguntaSeguranca(usuario),
});

// Favoritos saneados: só ids inteiros de produtos que existem, sem
// duplicar (ordem recebida), no máximo 200.
export const MAX_FAVORITOS = 200;
export const sanearFavoritos = (lista, produtos) => {
  const existentes = new Set(
    (Array.isArray(produtos) ? produtos : []).map((p) => p?.id)
  );
  const favoritos = [];
  for (const id of Array.isArray(lista) ? lista : []) {
    if (!Number.isInteger(id) || !existentes.has(id) || favoritos.includes(id)) continue;
    favoritos.push(id);
    if (favoritos.length >= MAX_FAVORITOS) break;
  }
  return favoritos;
};

// Formato do hash guardado: "scrypt$N$r$p$salt$hash" (salt e hash
// em base64url). Parâmetros fora da faixa = registro corrompido —
// rejeita aqui pra um db.json editado à mão não virar DoS no login
// (N gigante travaria a conferência da senha).
export const hashSenhaValido = (v) => {
  if (typeof v !== "string") return false;
  const partes = v.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [n, r, p] = partes.slice(1, 4).map(Number);
  if (!Number.isInteger(n) || n < 1024 || n > 65536 || (n & (n - 1)) !== 0) return false;
  if (!Number.isInteger(r) || r < 1 || r > 16) return false;
  if (!Number.isInteger(p) || p < 1 || p > 8) return false;
  const [, , , , salt, hash] = partes;
  if (!/^[A-Za-z0-9_-]+$/.test(salt) || !/^[A-Za-z0-9_-]+$/.test(hash)) return false;
  const saltBytes = Buffer.from(salt, "base64url").length;
  const hashBytes = Buffer.from(hash, "base64url").length;
  return saltBytes >= 8 && saltBytes <= 64 && hashBytes >= 32 && hashBytes <= 128;
};

// Pedido é do usuário se foi feito logado (usuarioId) OU se é
// pedido antigo (sem conta) com o mesmo e-mail do cliente — assim
// compra feita antes do cadastro aparece na conta. E-mail de outro
// cliente nunca entra.
export const pedidoPertenceAoUsuario = (pedido, usuario) => {
  if (!ehObjeto(pedido) || !ehObjeto(usuario)) return false;
  if (Number.isInteger(pedido.usuarioId) && pedido.usuarioId === usuario.id) return true;
  const emailConta = normalizarEmail(usuario.email);
  const emailPedido = normalizarEmail(ehObjeto(pedido.dados) ? pedido.dados.email : "");
  return emailConta !== "" && emailPedido === emailConta;
};
