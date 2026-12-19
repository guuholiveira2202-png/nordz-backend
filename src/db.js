// ============================================================
// Banco de dados simples em arquivo JSON (data/db.json).
// Na primeira execução, cria o arquivo já semeado com as
// categorias, o cupom BEMVINDO10 e listas vazias (sem
// produtos). Novas roupas entram pelo ADM.
// Pra produção de verdade, troque por um banco (Postgres etc.).
// ============================================================
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIAS_SEED, PRODUTOS_SEED } from "./produtosSeed.js";
import { ehObjeto, slugCategoria } from "./regras.js";

const pastaBackend = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PASTA_UPLOADS = join(pastaBackend, "uploads");
const CAMINHO_DB = join(pastaBackend, "data", "db.json");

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
  return {
    ...p,
    nome: typeof p.nome === "string" && p.nome.trim() ? p.nome : "Produto",
    categoria: slugCategoria(p.categoria) || "geral",
    precoAntigo: typeof p.precoAntigo === "number" && p.precoAntigo > p.preco ? p.precoAntigo : null,
    descricao: typeof p.descricao === "string" ? p.descricao : "",
    tamanhos,
    estoque,
    imagem: typeof p.imagem === "string" ? p.imagem : "",
    avaliacao: typeof p.avaliacao === "number" && Number.isFinite(p.avaliacao)
      ? Math.min(5, Math.max(0, p.avaliacao)) : 5,
    avaliacoes: Number.isInteger(p.avaliacoes) && p.avaliacoes >= 0 ? p.avaliacoes : 0,
    novo: Boolean(p.novo),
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
          .map((p) => ({
            ...p,
            itens: Array.isArray(p.itens) ? p.itens.filter(ehObjeto) : [],
            pagamento: ehObjeto(p.pagamento) ? p.pagamento : { tipo: null, parcelas: 1 },
            dados: ehObjeto(p.dados) ? p.dados : {},
            entrega: ehObjeto(p.entrega) ? p.entrega : {},
          }))
      : [],
    newsletter: Array.isArray(bruto.newsletter)
      ? bruto.newsletter.filter((n) => ehObjeto(n) && typeof n.email === "string")
      : [],
  };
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
