// ============================================================
// Banco de dados simples em arquivo JSON (data/db.json).
// Na primeira execução, cria o arquivo já semeado com as
// categorias, NENHUM produto (loja nasce vazia, roupas entram
// pelo ADM), o cupom BEMVINDO10 e listas vazias.
// Pra produção de verdade, troque por um banco (Postgres etc.).
// ============================================================
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIAS_SEED, PRODUTOS_SEED } from "./produtosSeed.js";

const pastaBackend = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PASTA_UPLOADS = join(pastaBackend, "uploads");
const CAMINHO_DB = join(pastaBackend, "data", "db.json");

const bancoInicial = () => ({
  categorias: CATEGORIAS_SEED,
  produtos: PRODUTOS_SEED,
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
});

let banco = null;

export const carregarBanco = () => {
  if (banco) return banco;
  mkdirSync(dirname(CAMINHO_DB), { recursive: true });
  mkdirSync(PASTA_UPLOADS, { recursive: true });
  if (existsSync(CAMINHO_DB)) {
    try {
      banco = { ...bancoInicial(), ...JSON.parse(readFileSync(CAMINHO_DB, "utf8")) };
      return banco;
    } catch {
      console.warn("⚠️ data/db.json inválido — recriando a partir da semente.");
    }
  }
  banco = bancoInicial();
  salvarBanco();
  return banco;
};

export const salvarBanco = () => {
  mkdirSync(dirname(CAMINHO_DB), { recursive: true });
  writeFileSync(CAMINHO_DB, JSON.stringify(banco, null, 2));
};
