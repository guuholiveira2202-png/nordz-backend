// ============================================================
// Banco de dados simples em arquivo JSON (data/db.json).
// Na primeira execução, cria o arquivo já semeado com as
// categorias, os 10 produtos da semente (sobrevivem ao restart
// do Render grátis), o cupom BEMVINDO10 e listas vazias.
// Novas roupas entram pelo ADM.
// Banco antigo (de antes da semente de 10 produtos, sem o marcador
// seedVersao) recebe as peças faltantes da semente UMA vez, na
// inicialização; com seedVersao gravado, produto apagado no ADM
// nunca ressuscita — quem manda é o ADM.
// Pra produção de verdade, troque por um banco (Postgres etc.).
// ============================================================
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIAS_SEED, PRODUTOS_SEED } from "./produtosSeed.js";
import {
  MAX_FAVORITOS,
  STATUS_PEDIDO,
  dataHoraISOValida,
  ehObjeto,
  emailValido,
  fotoProdutoValida,
  hashSenhaValido,
  normalizarEmail,
  sanearImagens,
  slugCategoria,
} from "./regras.js";

const pastaBackend = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PASTA_UPLOADS = join(pastaBackend, "uploads");
// NORDZ_DB_PATH permite rodar com banco temporário (testes) sem
// tocar no data/db.json real. Sem a variável, é o de sempre.
const CAMINHO_DB = process.env.NORDZ_DB_PATH
  ? join(process.env.NORDZ_DB_PATH)
  : join(pastaBackend, "data", "db.json");

// Versão da semente de produtos. 1 = só a Jaqueta (db sem o campo);
// 2 = 10 produtos (19 dez 2026). Banco com versão menor recebe os
// produtos da semente que faltam (por id) uma única vez.
export const SEED_VERSAO_ATUAL = 2;

// structuredClone: mexer no banco nunca pode mutar a semente
// (antes banco.produtos ERA o array da semente).
const bancoInicial = () => ({
  categorias: structuredClone(CATEGORIAS_SEED),
  produtos: structuredClone(PRODUTOS_SEED),
  cupons: [
    {
      codigo: "BEMVINDO10",
      descontoPct: 10,
      ativo: true,
      validade: null, // sem data de validade
      minimo: null, // sem valor mínimo de compra
      criadoEm: new Date().toISOString(),
    },
  ],
  pedidos: [],
  newsletter: [],
  seedVersao: SEED_VERSAO_ATUAL,
  // Contas de cliente (senha só como hash scrypt, ver server.js)
  usuarios: [],
  // "Avise-me" de tamanho esgotado (interessados, ver server.js)
  interessados: [],
  proximoInteressadoId: 1,
  // Próximo id de usuário: nunca reutiliza (pedido guarda usuarioId)
  proximoUsuarioId: 1,
  // Próximo id de produto: nunca reutiliza id de produto excluído
  // (pedido antigo guarda o id; reutilizar apontaria pro produto novo).
  proximoProdutoId: Math.max(0, ...PRODUTOS_SEED.map((p) => p.id)) + 1,
});

// ---- Saneamento: db.json parcial/legado/editado à mão não pode
// derrubar o servidor (produtos:null quebrava até o /api/saude).
const sanearProduto = (p) => {
  if (!ehObjeto(p) || !Number.isInteger(p.id) || p.id < 1) return null;
  if (!(typeof p.preco === "number" && Number.isFinite(p.preco) && p.preco > 0)) return null;
  const tamanhos = Array.isArray(p.tamanhos)
    ? [...new Set(p.tamanhos.filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim()))]
    : [];
  const estoque = {};
  if (ehObjeto(p.estoque)) {
    for (const [t, q] of Object.entries(p.estoque)) {
      if (Number.isInteger(q) && q >= 0) estoque[t] = q;
    }
  }
  for (const t of tamanhos) if (!(t in estoque)) estoque[t] = 0;
  // Fotos: saneia a galeria (só foto válida, sem duplicar, máx. 8) e
  // sincroniza `imagem` com a capa. Produto legado só com `imagem`
  // vira imagens=[imagem]; foto em formato inválido não fica.
  const imagens = Array.isArray(p.imagens)
    ? sanearImagens(p.imagens)
    : (fotoProdutoValida(p.imagem) ? [p.imagem.trim()] : []);
  return {
    ...p,
    nome: typeof p.nome === "string" && p.nome.trim() ? p.nome : "Produto",
    categoria: slugCategoria(p.categoria) || "geral",
    precoAntigo: typeof p.precoAntigo === "number" && p.precoAntigo > p.preco ? p.precoAntigo : null,
    descricao: typeof p.descricao === "string" ? p.descricao : "",
    tamanhos,
    estoque,
    imagens,
    imagem: imagens[0] ?? "",
    avaliacao: typeof p.avaliacao === "number" && Number.isFinite(p.avaliacao)
      ? Math.min(5, Math.max(0, p.avaliacao)) : 5,
    avaliacoes: Number.isInteger(p.avaliacoes) && p.avaliacoes >= 0 ? p.avaliacoes : 0,
    novo: Boolean(p.novo),
  };
};

// Pedido antigo (antes do rastreio) não tem historicoStatus,
// codigoRastreio nem previsaoEntrega — ganha os campos saneados e
// continua rastreável (a linha do tempo se monta pelo status atual
// + criadoEm). Status desconhecido volta pra "recebido".
const sanearPedido = (p) => ({
  ...p,
  status: STATUS_PEDIDO.includes(p.status) ? p.status : "recebido",
  criadoEm: dataHoraISOValida(p.criadoEm) ? p.criadoEm.trim() : null,
  atualizadoEm: dataHoraISOValida(p.atualizadoEm) ? p.atualizadoEm.trim() : null,
  historicoStatus: Array.isArray(p.historicoStatus)
    ? p.historicoStatus
        .filter((h) => ehObjeto(h) && STATUS_PEDIDO.includes(h.status) && dataHoraISOValida(h.em))
        .map((h) => ({ status: h.status, em: h.em.trim() }))
    : [],
  codigoRastreio: typeof p.codigoRastreio === "string" && p.codigoRastreio.trim()
    ? p.codigoRastreio.trim()
    : null,
  previsaoEntrega: dataHoraISOValida(p.previsaoEntrega) ? p.previsaoEntrega.trim() : null,
  itens: Array.isArray(p.itens) ? p.itens.filter(ehObjeto) : [],
  pagamento: ehObjeto(p.pagamento) ? p.pagamento : { tipo: null, parcelas: 1 },
  dados: ehObjeto(p.dados) ? p.dados : {},
  entrega: ehObjeto(p.entrega) ? p.entrega : {},
  // Conta que fez o pedido (null = compra antiga/sem login)
  usuarioId: Number.isInteger(p.usuarioId) && p.usuarioId >= 1 ? p.usuarioId : null,
});

// Usuário corrompido/legado não derruba o servidor: sem id, nome,
// e-mail válido ou hash de senha no formato certo, o registro cai
// fora. Só os campos conhecidos ficam — campo extra (ex.: uma
// "senha" pura editada à mão) nunca é mantido nem regravado.
const sanearUsuario = (u) => {
  if (!ehObjeto(u) || !Number.isInteger(u.id) || u.id < 1) return null;
  const nome = typeof u.nome === "string" ? u.nome.trim() : "";
  const email = normalizarEmail(u.email);
  if (!nome || nome.length > 120 || !emailValido(email)) return null;
  if (!hashSenhaValido(u.senhaHash)) return null;
  // Pergunta de segurança só vale com o hash da resposta junto (e
  // vice-versa): metade do par é registro quebrado — cai os dois e
  // a conta recupera pelo código do ADM. Conta antiga sem pergunta
  // continua válida, só sem recuperação por pergunta.
  const pergunta = typeof u.perguntaSeguranca === "string"
    ? u.perguntaSeguranca.trim() : "";
  const temPergunta = pergunta.length >= 3 && pergunta.length <= 120
    && hashSenhaValido(u.respostaSegurancaHash);
  // Código temporário do ADM: só o hash + validade ISO. Expirado
  // pode ficar (a conferência rejeita), quebrado cai fora.
  const codigo = ehObjeto(u.codigoRedefinicao)
    && hashSenhaValido(u.codigoRedefinicao.hash)
    && dataHoraISOValida(u.codigoRedefinicao.expiraEm)
    ? { hash: u.codigoRedefinicao.hash, expiraEm: u.codigoRedefinicao.expiraEm.trim() }
    : null;
  // Favoritos: ids inteiros sem duplicar, máx. 200. (Existência do
  // produto é conferida no sanearBanco, depois da migração.)
  const favoritos = [];
  for (const id of Array.isArray(u.favoritos) ? u.favoritos : []) {
    if (!Number.isInteger(id) || id < 1 || favoritos.includes(id)) continue;
    favoritos.push(id);
    if (favoritos.length >= MAX_FAVORITOS) break;
  }
  return {
    id: u.id,
    nome,
    email,
    senhaHash: u.senhaHash,
    perguntaSeguranca: temPergunta ? pergunta : null,
    respostaSegurancaHash: temPergunta ? u.respostaSegurancaHash : null,
    codigoRedefinicao: codigo,
    favoritos,
    // Sobe a cada redefinição de senha: token antigo (com a versão
    // anterior) deixa de valer. Conta antiga = 0.
    senhaVersao: Number.isInteger(u.senhaVersao) && u.senhaVersao >= 0
      ? u.senhaVersao : 0,
    criadoEm: dataHoraISOValida(u.criadoEm) ? u.criadoEm.trim() : null,
  };
};

// Interessado do "avise-me": registro quebrado cai fora; campo
// extra não fica. produtoNome é foto do nome na hora do pedido —
// continua na lista do ADM mesmo se o produto for excluído depois.
const sanearInteressado = (i) => {
  if (!ehObjeto(i) || !Number.isInteger(i.id) || i.id < 1) return null;
  if (!Number.isInteger(i.produtoId) || i.produtoId < 1) return null;
  const tamanho = typeof i.tamanho === "string" ? i.tamanho.trim() : "";
  const email = normalizarEmail(i.email);
  if (!tamanho || tamanho.length > 20 || !emailValido(email)) return null;
  return {
    id: i.id,
    produtoId: i.produtoId,
    produtoNome: typeof i.produtoNome === "string" && i.produtoNome.trim()
      ? i.produtoNome.trim().slice(0, 200) : "Produto",
    tamanho,
    email,
    nome: typeof i.nome === "string" && i.nome.trim()
      ? i.nome.trim().slice(0, 120) : null,
    usuarioId: Number.isInteger(i.usuarioId) && i.usuarioId >= 1 ? i.usuarioId : null,
    criadoEm: dataHoraISOValida(i.criadoEm) ? i.criadoEm.trim() : null,
  };
};

const sanearBanco = (bruto) => {
  const inicial = bancoInicial();
  if (!ehObjeto(bruto)) return inicial;
  const banco = {
    categorias: Array.isArray(bruto.categorias)
      ? bruto.categorias.filter((c) => ehObjeto(c) && typeof c.id === "string" && c.id)
      : inicial.categorias,
    produtos: Array.isArray(bruto.produtos)
      ? bruto.produtos.map(sanearProduto).filter(Boolean)
      : inicial.produtos,
    cupons: Array.isArray(bruto.cupons)
      ? bruto.cupons.filter((c) => ehObjeto(c) && typeof c.codigo === "string" && c.codigo)
      : inicial.cupons,
    pedidos: Array.isArray(bruto.pedidos)
      ? bruto.pedidos
          .filter((p) => ehObjeto(p) && typeof p.numero === "string" && p.numero)
          .map(sanearPedido)
      : [],
    newsletter: Array.isArray(bruto.newsletter)
      ? bruto.newsletter.filter((n) => ehObjeto(n) && typeof n.email === "string")
      : [],
    seedVersao: SEED_VERSAO_ATUAL,
    usuarios: [],
    interessados: [],
  };
  // Migração da semente (uma vez): banco de antes desta versão
  // (sem seedVersao ou com versão menor — ex.: o do Render, só com
  // a Jaqueta) recebe os produtos da semente que faltam, por id,
  // sem duplicar os que já estão e sem mexer nos existentes
  // (preço/estoque editados no ADM ficam). Categorias da semente
  // que faltarem entram junto. Com seedVersao atual gravado, nada
  // é inserido: produto que o ADM apagar depois NÃO ressuscita.
  const versaoBruta = Number.isInteger(bruto.seedVersao) ? bruto.seedVersao : 0;
  if (versaoBruta < SEED_VERSAO_ATUAL) {
    const idsExistentes = new Set(banco.produtos.map((p) => p.id));
    for (const produtoSeed of PRODUTOS_SEED) {
      if (!idsExistentes.has(produtoSeed.id)) {
        banco.produtos.push(structuredClone(produtoSeed));
      }
    }
    banco.produtos.sort((a, b) => a.id - b.id);
    const categoriasExistentes = new Set(banco.categorias.map((c) => c.id));
    for (const categoriaSeed of CATEGORIAS_SEED) {
      if (!categoriasExistentes.has(categoriaSeed.id)) {
        banco.categorias.push(structuredClone(categoriaSeed));
      }
    }
  }
  // Interessados saneados sem duplicar id nem o mesmo pedido
  // (e-mail+produto+tamanho; o primeiro fica).
  if (Array.isArray(bruto.interessados)) {
    const idsVistos = new Set();
    const pedidosVistos = new Set();
    for (const brutoInteressado of bruto.interessados) {
      const interessado = sanearInteressado(brutoInteressado);
      if (!interessado || idsVistos.has(interessado.id)) continue;
      const chave = `${interessado.email}|${interessado.produtoId}|${interessado.tamanho}`;
      if (pedidosVistos.has(chave)) continue;
      idsVistos.add(interessado.id);
      pedidosVistos.add(chave);
      banco.interessados.push(interessado);
    }
  }
  const maiorInteressadoId = Math.max(0, ...banco.interessados.map((i) => i.id));
  banco.proximoInteressadoId = Number.isInteger(bruto.proximoInteressadoId)
    && bruto.proximoInteressadoId > maiorInteressadoId
    ? bruto.proximoInteressadoId
    : maiorInteressadoId + 1;
  // Usuários saneados sem duplicar id nem e-mail (o primeiro fica)
  if (Array.isArray(bruto.usuarios)) {
    const idsVistos = new Set();
    const emailsVistos = new Set();
    for (const brutoUsuario of bruto.usuarios) {
      const usuario = sanearUsuario(brutoUsuario);
      if (!usuario || idsVistos.has(usuario.id) || emailsVistos.has(usuario.email)) continue;
      idsVistos.add(usuario.id);
      emailsVistos.add(usuario.email);
      banco.usuarios.push(usuario);
    }
  }
  // Favorito de produto que não existe mais (excluído no ADM) sai
  // da lista — depois da migração, pra peça nova da semente valer.
  const idsProdutos = new Set(banco.produtos.map((p) => p.id));
  for (const usuario of banco.usuarios) {
    usuario.favoritos = usuario.favoritos.filter((id) => idsProdutos.has(id));
  }
  // Contador de id de usuário: respeita o salvo, nunca abaixo do
  // maior id já usado em conta OU pedido (usuarioId antigo).
  const maiorUsuarioId = Math.max(
    0,
    ...banco.usuarios.map((u) => u.id),
    ...banco.pedidos.map((p) => p.usuarioId ?? 0)
  );
  banco.proximoUsuarioId = Number.isInteger(bruto.proximoUsuarioId)
    && bruto.proximoUsuarioId > maiorUsuarioId
    ? bruto.proximoUsuarioId
    : maiorUsuarioId + 1;
  // Contador de id: respeita o salvo, mas nunca abaixo do maior id
  // já usado em produto OU pedido antigo.
  const maiorIdUsado = Math.max(
    0,
    ...banco.produtos.map((p) => p.id),
    ...banco.pedidos.flatMap((p) => p.itens.map((i) => (Number.isInteger(i.id) ? i.id : 0)))
  );
  banco.proximoProdutoId = Number.isInteger(bruto.proximoProdutoId)
    && bruto.proximoProdutoId > maiorIdUsado
    ? bruto.proximoProdutoId
    : maiorIdUsado + 1;
  return banco;
};

let banco = null;

export const carregarBanco = () => {
  if (banco) return banco;
  mkdirSync(dirname(CAMINHO_DB), { recursive: true });
  mkdirSync(PASTA_UPLOADS, { recursive: true });
  if (existsSync(CAMINHO_DB)) {
    try {
      const bruto = JSON.parse(readFileSync(CAMINHO_DB, "utf8"));
      if (!ehObjeto(bruto)) throw new Error("db.json não é um objeto");
      banco = sanearBanco(bruto);
      // Migração da semente rodou: grava já com seedVersao atual,
      // pra ela ser uma vez só mesmo se o servidor cair antes de
      // qualquer outra escrita (e o ADM poder apagar peça nova
      // sem ela voltar no próximo restart).
      if (bruto.seedVersao !== banco.seedVersao) salvarBanco();
      return banco;
    } catch {
      // Não apaga o arquivo ruim: guarda backup pra recuperar na mão
      const backup = `${CAMINHO_DB}.corrompido-${new Date().toISOString().replace(/[:.]/g, "-")}`;
      try { copyFileSync(CAMINHO_DB, backup); } catch { /* segue mesmo assim */ }
      console.warn(`⚠️ data/db.json inválido — backup em ${backup}; recriando a partir da semente.`);
    }
  }
  banco = bancoInicial();
  salvarBanco();
  return banco;
};

export const salvarBanco = () => {
  mkdirSync(dirname(CAMINHO_DB), { recursive: true });
  // Escrita atômica: grava em temporário e renomeia por cima.
  // Cair no meio da escrita não deixa o db.json pela metade.
  const temporario = `${CAMINHO_DB}.tmp-${process.pid}`;
  writeFileSync(temporario, JSON.stringify(banco, null, 2));
  renameSync(temporario, CAMINHO_DB);
};
