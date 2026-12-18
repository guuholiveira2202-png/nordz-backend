// ============================================================
// Backend da NORDZ — Node.js + Express (JavaScript moderno).
//
// Rotas públicas (loja):
//   GET  /api/saude                 health check
//   GET  /api/produtos              lista (?categoria= e ?busca=)
//   GET  /api/produtos/:id          um produto
//   POST /api/cupons/validar        valida cupom { codigo, subtotal }
//   POST /api/pedidos               cria pedido (recalcula tudo)
//   GET  /api/pedidos/:numero       consulta status do pedido
//   POST /api/newsletter            salva e-mail { email }
//
// Rotas do ADM (header x-admin-key, ver README):
//   POST   /api/produtos            adicionar roupa nova
//   PUT/PATCH /api/produtos/:id     editar produto/estoque
//   DELETE /api/produtos/:id        excluir produto
//   GET    /api/pedidos             lista completa de pedidos
//   PATCH  /api/pedidos/:numero/status   mudar status
//   GET/POST /api/cupons            listar/criar cupons
//   PATCH  /api/cupons/:codigo      ativar/desativar/editar
//   DELETE /api/cupons/:codigo      excluir cupom
//   POST   /api/admin/upload        enviar foto (base64) do produto
//   GET    /uploads/<arquivo>       fotos enviadas pelo ADM
//
// Pagamento é SIMULADO. Banco = arquivo JSON local (data/db.json).
// ============================================================
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import { PASTA_UPLOADS, carregarBanco, salvarBanco } from "./db.js";
import {
  STATUS_PEDIDO,
  emailValido,
  montarPedido,
  movimentarEstoque,
  normalizarProduto,
  validarCupom,
  validarProduto,
} from "./regras.js";

const app = express();
const PORTA = Number(process.env.PORT) || 3333;
// Chave do ADM: troque em produção com a variável ADMIN_KEY.
// O padrão abaixo é só pra desenvolvimento local (ver README).
const CHAVE_ADMIN = process.env.ADMIN_KEY || "nordz-admin";

const banco = carregarBanco();

// ---------- Middlewares ----------
// CORS liberado pro front local (Live Server, Vite, ADM).
// Em produção, restrinja para o domínio da sua loja.
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-key");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  return next();
});
// Limite maior pra aceitar a foto em base64 do ADM (máx. ~3 MB de imagem)
app.use(express.json({ limit: "5mb" }));
app.use("/uploads", express.static(PASTA_UPLOADS));

const erro = (res, status, mensagem) => res.status(status).json({ erro: mensagem });

// Só o site ADM (com a chave certa) passa daqui
const exigirAdmin = (req, res, next) => {
  if (req.get("x-admin-key") !== CHAVE_ADMIN) {
    return erro(res, 401, "Chave de ADM inválida ou ausente (header x-admin-key).");
  }
  return next();
};
const ehAdmin = (req) => req.get("x-admin-key") === CHAVE_ADMIN;

// ---------- Saúde ----------
app.get("/api/saude", (_req, res) => {
  res.json({
    ok: true,
    loja: "NORDZ",
    produtos: banco.produtos.length,
    pedidos: banco.pedidos.length,
    agora: new Date().toISOString(),
  });
});

// ---------- Produtos (público) ----------
app.get("/api/produtos", (req, res) => {
  const { categoria, busca } = req.query;
  const termo = String(busca ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const lista = banco.produtos.filter((p) => {
    if (categoria && p.categoria !== categoria) return false;
    if (!termo) return true;
    const texto = `${p.nome} ${p.categoria} ${p.descricao}`
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return texto.includes(termo);
  });
  res.json(lista);
});

app.get("/api/produtos/:id", (req, res) => {
  const produto = banco.produtos.find((p) => p.id === Number(req.params.id));
  if (!produto) return erro(res, 404, "Produto não encontrado.");
  return res.json(produto);
});

// ---------- Produtos (ADM: adicionar/editar/excluir roupa) ----------
app.post("/api/produtos", exigirAdmin, (req, res) => {
  const erros = validarProduto(req.body);
  if (erros.length) return erro(res, 400, erros.join(" "));
  const proximoId = Math.max(0, ...banco.produtos.map((p) => p.id)) + 1;
  const produto = { id: proximoId, ...normalizarProduto(req.body) };
  banco.produtos.push(produto);
  // Categoria nova criada no ADM entra na lista de categorias
  if (!banco.categorias.some((c) => c.id === produto.categoria)) {
    banco.categorias.push({
      id: produto.categoria,
      nome: produto.categoria.charAt(0).toUpperCase() + produto.categoria.slice(1),
      descricao: "Novidades da loja.",
    });
  }
  salvarBanco();
  return res.status(201).json(produto);
});

const editarProduto = (req, res) => {
  const produto = banco.produtos.find((p) => p.id === Number(req.params.id));
  if (!produto) return erro(res, 404, "Produto não encontrado.");
  const erros = validarProduto(req.body, { parcial: true });
  if (erros.length) return erro(res, 400, erros.join(" "));
  Object.assign(produto, normalizarProduto(req.body, produto));
  salvarBanco();
  return res.json(produto);
};
app.put("/api/produtos/:id", exigirAdmin, editarProduto);
app.patch("/api/produtos/:id", exigirAdmin, editarProduto);

app.delete("/api/produtos/:id", exigirAdmin, (req, res) => {
  const indice = banco.produtos.findIndex((p) => p.id === Number(req.params.id));
  if (indice < 0) return erro(res, 404, "Produto não encontrado.");
  const [removido] = banco.produtos.splice(indice, 1);
  salvarBanco();
  return res.json({ ok: true, removido: removido.nome });
});

// ---------- Upload de foto do produto (ADM) ----------
// Recebe { nomeArquivo, tipo, dadosBase64 } e salva em uploads/
// com nome seguro gerado aqui (nunca usa o nome que veio).
const TIPOS_IMAGEM = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const TAMANHO_MAX_UPLOAD = 3 * 1024 * 1024; // 3 MB

app.post("/api/admin/upload", exigirAdmin, (req, res) => {
  const { tipo, dadosBase64 } = req.body ?? {};
  const extensao = TIPOS_IMAGEM[tipo];
  if (!extensao) {
    return erro(res, 400, "Tipo de imagem não aceito. Use JPG, PNG, WEBP ou GIF.");
  }
  if (typeof dadosBase64 !== "string" || !dadosBase64) {
    return erro(res, 400, "Envie a imagem em dadosBase64.");
  }
  const buffer = Buffer.from(dadosBase64, "base64");
  if (buffer.length === 0 || buffer.length > TAMANHO_MAX_UPLOAD) {
    return erro(res, 400, "Imagem vazia ou maior que 3 MB.");
  }
  const nomeArquivo = `produto-${Date.now()}-${randomBytes(4).toString("hex")}.${extensao}`;
  writeFileSync(join(PASTA_UPLOADS, nomeArquivo), buffer);
  const url = `/uploads/${nomeArquivo}`;
  return res.status(201).json({ ok: true, url, caminho: url });
});

// ---------- Cupons ----------
app.post("/api/cupons/validar", (req, res) => {
  const subtotal = Number(req.body?.subtotal) || 0;
  const { cupom, erro: mensagem } = validarCupom(banco, req.body?.codigo, subtotal);
  if (mensagem) return erro(res, 400, mensagem);
  if (!cupom) return erro(res, 400, "Informe o código do cupom.");
  return res.json({
    ok: true,
    codigo: cupom.codigo,
    descontoPct: cupom.descontoPct,
    desconto: Math.round(subtotal * cupom.descontoPct) / 100,
  });
});

app.get("/api/cupons", exigirAdmin, (_req, res) => res.json(banco.cupons));

app.post("/api/cupons", exigirAdmin, (req, res) => {
  const codigo = String(req.body?.codigo ?? "").trim().toUpperCase();
  const descontoPct = Number(req.body?.descontoPct);
  if (!/^[A-Z0-9_-]{3,30}$/.test(codigo)) {
    return erro(res, 400, "Código do cupom: 3 a 30 letras/números, sem espaços.");
  }
  if (!(descontoPct > 0 && descontoPct <= 90)) {
    return erro(res, 400, "Desconto precisa ser de 1% a 90%.");
  }
  if (banco.cupons.some((c) => c.codigo === codigo)) {
    return erro(res, 409, `Já existe um cupom ${codigo}.`);
  }
  const cupom = {
    codigo,
    descontoPct,
    ativo: req.body?.ativo !== false,
    validade: req.body?.validade || null,
    minimo: req.body?.minimo ? Number(req.body.minimo) : null,
    criadoEm: new Date().toISOString(),
  };
  banco.cupons.push(cupom);
  salvarBanco();
  return res.status(201).json(cupom);
});

app.patch("/api/cupons/:codigo", exigirAdmin, (req, res) => {
  const cupom = banco.cupons.find(
    (c) => c.codigo === String(req.params.codigo).toUpperCase()
  );
  if (!cupom) return erro(res, 404, "Cupom não encontrado.");
  if (req.body?.ativo !== undefined) cupom.ativo = Boolean(req.body.ativo);
  if (req.body?.descontoPct !== undefined) {
    const pct = Number(req.body.descontoPct);
    if (!(pct > 0 && pct <= 90)) return erro(res, 400, "Desconto precisa ser de 1% a 90%.");
    cupom.descontoPct = pct;
  }
  if (req.body?.validade !== undefined) cupom.validade = req.body.validade || null;
  if (req.body?.minimo !== undefined) {
    cupom.minimo = req.body.minimo ? Number(req.body.minimo) : null;
  }
  salvarBanco();
  return res.json(cupom);
});

app.delete("/api/cupons/:codigo", exigirAdmin, (req, res) => {
  const indice = banco.cupons.findIndex(
    (c) => c.codigo === String(req.params.codigo).toUpperCase()
  );
  if (indice < 0) return erro(res, 404, "Cupom não encontrado.");
  const [removido] = banco.cupons.splice(indice, 1);
  salvarBanco();
  return res.json({ ok: true, removido: removido.codigo });
});

// ---------- Pedidos ----------
app.post("/api/pedidos", (req, res) => {
  const { pedido, erro: mensagem, status } = montarPedido(banco, req.body);
  if (mensagem) return erro(res, status ?? 400, mensagem);
  // Número único (se repetir, sorteia outro)
  while (banco.pedidos.some((p) => p.numero === pedido.numero)) {
    pedido.numero = `NORDZ-${Math.floor(100000 + Math.random() * 900000)}`;
  }
  movimentarEstoque(banco, pedido, -1); // baixa o estoque
  banco.pedidos.push(pedido);
  salvarBanco();
  return res.status(201).json(pedido);
});

// Lista completa: só o ADM (a loja não precisa ver pedidos dos outros)
app.get("/api/pedidos", exigirAdmin, (_req, res) => {
  res.json([...banco.pedidos].reverse()); // mais recentes primeiro
});

app.get("/api/pedidos/:numero", (req, res) => {
  const pedido = banco.pedidos.find((p) => p.numero === req.params.numero);
  if (!pedido) return erro(res, 404, "Pedido não encontrado.");
  if (ehAdmin(req)) return res.json(pedido); // ADM vê tudo
  // Consulta pública: só status/resumo, sem dados pessoais
  return res.json({
    numero: pedido.numero,
    status: pedido.status,
    criadoEm: pedido.criadoEm,
    itens: pedido.itens.map(({ nome, tamanho, quantidade }) => ({ nome, tamanho, quantidade })),
    pagamento: { tipo: pedido.pagamento.tipo, parcelas: pedido.pagamento.parcelas },
    total: pedido.total,
    prazoEntrega: pedido.prazoEntrega,
  });
});

app.patch("/api/pedidos/:numero/status", exigirAdmin, (req, res) => {
  const pedido = banco.pedidos.find((p) => p.numero === req.params.numero);
  if (!pedido) return erro(res, 404, "Pedido não encontrado.");
  const novoStatus = String(req.body?.status ?? "");
  if (!STATUS_PEDIDO.includes(novoStatus)) {
    return erro(res, 400, `Status inválido. Use: ${STATUS_PEDIDO.join(", ")}.`);
  }
  const eraCancelado = pedido.status === "cancelado";
  if (novoStatus === "cancelado" && !eraCancelado && pedido.estoqueBaixado) {
    movimentarEstoque(banco, pedido, +1); // devolve o estoque
    pedido.estoqueBaixado = false;
  }
  if (novoStatus !== "cancelado" && eraCancelado && !pedido.estoqueBaixado) {
    // Reativar: confere se ainda tem estoque antes de baixar de novo
    for (const item of pedido.itens) {
      const produto = banco.produtos.find((p) => p.id === item.id);
      if (!produto || (produto.estoque?.[item.tamanho] ?? 0) < item.quantidade) {
        return erro(res, 409, `Sem estoque pra reativar: ${item.nome} (tam. ${item.tamanho}).`);
      }
    }
    movimentarEstoque(banco, pedido, -1);
    pedido.estoqueBaixado = true;
  }
  pedido.status = novoStatus;
  salvarBanco();
  return res.json(pedido);
});

// ---------- Newsletter ----------
app.post("/api/newsletter", (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  if (!emailValido(email)) return erro(res, 400, "Digite um e-mail válido.");
  if (!banco.newsletter.some((n) => n.email === email)) {
    banco.newsletter.push({ email, criadoEm: new Date().toISOString() });
    salvarBanco();
  }
  return res.status(201).json({ ok: true, email, cupom: "BEMVINDO10" });
});

// Rota não encontrada / JSON inválido
app.use((_req, res) => erro(res, 404, "Rota não encontrada."));
app.use((err, _req, res, _next) => {
  if (err?.type === "entity.too.large") {
    return erro(res, 413, "Arquivo muito grande (limite de 3 MB pra foto).");
  }
  if (err instanceof SyntaxError) return erro(res, 400, "JSON inválido no corpo da requisição.");
  console.error(err);
  return erro(res, 500, "Erro interno do servidor.");
});

app.listen(PORTA, () => {
  console.log(`🧊 Backend NORDZ rodando em http://localhost:${PORTA}`);
  console.log(`   Saúde:  http://localhost:${PORTA}/api/saude`);
  console.log(`   ADM:    chave ${process.env.ADMIN_KEY ? "da variável ADMIN_KEY" : "padrão de desenvolvimento (nordz-admin) — troque em produção"}`);
});
