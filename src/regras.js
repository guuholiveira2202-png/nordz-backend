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

export const STATUS_PEDIDO = ["recebido", "pago", "enviado", "entregue", "cancelado"];

const arredondar = (valor) => Math.round(valor * 100) / 100;
export const soDigitos = (texto = "") => String(texto).replace(/\D/g, "");
export const emailValido = (v = "") => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim());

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
export const validarCupom = (banco, codigoBruto, subtotal) => {
  const codigo = String(codigoBruto ?? "").trim().toUpperCase();
  if (!codigo) return { cupom: null };
  const cupom = banco.cupons.find((c) => c.codigo === codigo);
  if (!cupom) return { erro: `Cupom ${codigo} não existe.` };
  if (!cupom.ativo) return { erro: `Cupom ${codigo} está desativado.` };
  if (cupom.validade && new Date(`${cupom.validade}T23:59:59`) < new Date()) {
    return { erro: `Cupom ${codigo} venceu em ${formatarData(new Date(`${cupom.validade}T12:00:00`))}.` };
  }
  if (cupom.minimo && subtotal < cupom.minimo) {
    return { erro: `Cupom ${codigo} vale em compras a partir de R$ ${cupom.minimo.toFixed(2).replace(".", ",")}.` };
  }
  return { cupom };
};

// ---------- Pedido ----------
// Valida e monta o pedido recalculando tudo a partir do banco.
// Devolve { pedido } ou { erro, status }.
export const montarPedido = (banco, corpo = {}) => {
  const { itens, cupom: codigoCupom, dados = {}, entrega = {}, pagamento = {} } = corpo;

  if (!Array.isArray(itens) || itens.length === 0) {
    return { erro: "O pedido precisa de pelo menos um item.", status: 400 };
  }
  if (!dados.nome?.trim() || !emailValido(dados.email ?? "")) {
    return { erro: "Informe nome completo e um e-mail válido.", status: 400 };
  }
  const opcaoFrete = OPCOES_FRETE.find((o) => o.id === entrega.freteId) ?? OPCOES_FRETE[0];
  if (opcaoFrete.id !== "retirada") {
    const obrigatorios = ["cep", "endereco", "numero", "bairro", "cidade", "uf"];
    if (obrigatorios.some((campo) => !String(entrega[campo] ?? "").trim())) {
      return { erro: "Preencha o endereço de entrega completo.", status: 400 };
    }
    if (soDigitos(entrega.cep).length !== 8) {
      return { erro: "CEP inválido: precisa de 8 números.", status: 400 };
    }
  }
  if (!["pix", "cartao", "boleto"].includes(pagamento.tipo)) {
    return { erro: "Forma de pagamento inválida (pix, cartao ou boleto).", status: 400 };
  }

  // Itens: confere produto, tamanho, quantidade e ESTOQUE
  const itensDetalhados = [];
  for (const item of itens) {
    const produto = banco.produtos.find((p) => p.id === Number(item.id));
    if (!produto) return { erro: `Produto ${item.id} não existe.`, status: 400 };
    const tamanho = String(item.tamanho ?? "");
    if (!produto.tamanhos.includes(tamanho)) {
      return { erro: `${produto.nome} não tem o tamanho ${tamanho}.`, status: 400 };
    }
    const quantidade = Number(item.quantidade);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 50) {
      return { erro: `Quantidade inválida para ${produto.nome}.`, status: 400 };
    }
    const estoque = produto.estoque?.[tamanho] ?? 0;
    if (estoque < quantidade) {
      return {
        erro: estoque === 0
          ? `${produto.nome} (tam. ${tamanho}) está esgotado.`
          : `Só restam ${estoque} un. de ${produto.nome} (tam. ${tamanho}).`,
        status: 409,
      };
    }
    itensDetalhados.push({
      id: produto.id,
      nome: produto.nome,
      categoria: produto.categoria,
      imagem: produto.imagem,
      tamanho,
      quantidade,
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
    parcelas = Number(pagamento.parcelas ?? 1);
    if (!parcelasValidas(total).includes(parcelas)) {
      return {
        erro: `Parcelamento inválido: escolha de 1x a ${parcelasValidas(total).at(-1)}x (parcela mínima de R$ ${PARCELA_MINIMA}).`,
        status: 400,
      };
    }
  }

  const numero = `NORDZ-${Math.floor(100000 + Math.random() * 900000)}`;
  const pedido = {
    numero,
    status: "recebido",
    criadoEm: new Date().toISOString(),
    itens: itensDetalhados,
    cupomAplicado: cupom?.codigo ?? null,
    dados: {
      nome: dados.nome.trim(),
      email: dados.email.trim(),
      telefone: dados.telefone ?? "",
      cpf: dados.cpf ?? "",
    },
    entrega: { ...entrega, freteId: opcaoFrete.id },
    pagamento: {
      tipo: pagamento.tipo,
      parcelas,
      bandeira: pagamento.tipo === "cartao" ? (pagamento.bandeira ?? null) : null,
      finalCartao: pagamento.tipo === "cartao" ? (pagamento.finalCartao ?? null) : null,
    },
    subtotal,
    desconto,
    descontoPix,
    frete,
    total,
    codigoPix: pagamento.tipo === "pix" ? codigoPixSimulado(numero, total) : null,
    codigoBoleto: pagamento.tipo === "boleto" ? codigoBoletoSimulado(numero) : null,
    vencimentoBoleto: pagamento.tipo === "boleto" ? formatarData(somarDiasUteis(2)) : null,
    prazoEntrega: `${opcaoFrete.nome} · ${opcaoFrete.prazo} (até ${formatarData(somarDiasUteis(opcaoFrete.diasMax))})`,
    estoqueBaixado: true,
  };
  return { pedido };
};

// Baixa/devolve o estoque dos itens de um pedido
export const movimentarEstoque = (banco, pedido, direcao) => {
  // direcao: -1 baixa (vendeu), +1 devolve (cancelou)
  for (const item of pedido.itens) {
    const produto = banco.produtos.find((p) => p.id === item.id);
    if (!produto) continue;
    produto.estoque = produto.estoque ?? {};
    produto.estoque[item.tamanho] =
      Math.max(0, (produto.estoque[item.tamanho] ?? 0) + direcao * item.quantidade);
  }
};

// Códigos simulados de Pix/boleto (não pagam nada de verdade)
export const codigoPixSimulado = (numero, total) =>
  `00020126580014BR.GOV.BCB.PIX0136nordz-simulacao-${numero.toLowerCase()}52040000530398654${total.toFixed(2).length}${total.toFixed(2)}5802BR5913NORDZ LOJA6009SAO PAULO62070503***6304SIMU`;

export const codigoBoletoSimulado = (numero) => {
  const base = soDigitos(numero).padStart(6, "0");
  return `34191.79001 01043.510047 91020.150008 1 ${base}0000000000`;
};

// ---------- Validação de produto (ADM) ----------
export const validarProduto = (corpo = {}, { parcial = false } = {}) => {
  const erros = [];
  const tem = (campo) => corpo[campo] !== undefined && corpo[campo] !== null && corpo[campo] !== "";
  if (!parcial || tem("nome")) {
    if (!String(corpo.nome ?? "").trim()) erros.push("Nome é obrigatório.");
  }
  if (!parcial || tem("categoria")) {
    if (!String(corpo.categoria ?? "").trim()) erros.push("Categoria é obrigatória.");
  }
  if (!parcial || tem("preco")) {
    if (!(Number(corpo.preco) > 0)) erros.push("Preço precisa ser maior que zero.");
  }
  if (tem("precoAntigo") && !(Number(corpo.precoAntigo) > 0)) {
    erros.push("Preço antigo precisa ser maior que zero (ou vazio).");
  }
  if (!parcial || tem("tamanhos")) {
    if (!Array.isArray(corpo.tamanhos) || corpo.tamanhos.length === 0) {
      erros.push("Informe pelo menos um tamanho.");
    }
  }
  if (tem("imagem") && !/^(https?:\/\/|\/uploads\/)/.test(String(corpo.imagem))) {
    erros.push("Imagem precisa ser uma URL (http/https) ou upload do ADM.");
  }
  if (tem("avaliacao") && (Number(corpo.avaliacao) < 0 || Number(corpo.avaliacao) > 5)) {
    erros.push("Avaliação vai de 0 a 5.");
  }
  if (corpo.estoque !== undefined) {
    if (typeof corpo.estoque !== "object" || corpo.estoque === null || Array.isArray(corpo.estoque)) {
      erros.push("Estoque precisa ser um objeto { tamanho: quantidade }.");
    } else if (Object.values(corpo.estoque).some((q) => !Number.isInteger(Number(q)) || Number(q) < 0)) {
      erros.push("Estoque: quantidades precisam ser números inteiros a partir de 0.");
    }
  }
  return erros;
};

// Normaliza o produto vindo do ADM antes de salvar
export const normalizarProduto = (corpo, existente = {}) => {
  const tamanhos = (corpo.tamanhos ?? existente.tamanhos ?? [])
    .map((t) => String(t).trim()).filter(Boolean);
  const estoqueBruto = corpo.estoque ?? existente.estoque ?? {};
  const estoque = Object.fromEntries(
    tamanhos.map((t) => [t, Math.max(0, Math.trunc(Number(estoqueBruto[t] ?? 0)))])
  );
  return {
    ...existente,
    nome: String(corpo.nome ?? existente.nome ?? "").trim(),
    categoria: String(corpo.categoria ?? existente.categoria ?? "").trim().toLowerCase(),
    preco: Math.round(Number(corpo.preco ?? existente.preco) * 100) / 100,
    precoAntigo: corpo.precoAntigo === null || corpo.precoAntigo === ""
      ? null
      : corpo.precoAntigo !== undefined
        ? Math.round(Number(corpo.precoAntigo) * 100) / 100
        : (existente.precoAntigo ?? null),
    descricao: String(corpo.descricao ?? existente.descricao ?? "").trim(),
    tamanhos,
    estoque,
    imagem: String(corpo.imagem ?? existente.imagem ?? "").trim(),
    avaliacao: corpo.avaliacao !== undefined && corpo.avaliacao !== ""
      ? Math.min(5, Math.max(0, Number(corpo.avaliacao)))
      : (existente.avaliacao ?? 5),
    avaliacoes: existente.avaliacoes ?? 0,
    novo: corpo.novo !== undefined ? Boolean(corpo.novo) : Boolean(existente.novo),
  };
};
