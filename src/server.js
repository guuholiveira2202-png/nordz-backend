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
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import { PASTA_UPLOADS, carregarBanco, salvarBanco } from "./db.js";
import {
  STATUS_PEDIDO,
  ehObjeto,
  emailValido,
  montarPedido,
  movimentarEstoque,
  normalizarProduto,
  slugCategoria,
  validarCupom,
  validarDadosCupom,
  validarProduto,
} from "./regras.js";

const app = express();
app.disable("x-powered-by");
const PORTA = Number(process.env.PORT) || 3333;
// Chave do ADM: troque em produção com a variável ADMIN_KEY.
// O padrão abaixo é só pra desenvolvimento local (ver README).
const CHAVE_ADMIN = process.env.ADMIN_KEY || "nordz-admin";

const banco = carregarBanco();

// ---------- Middlewares ----------
// CORS liberado pro front local (Live Server, Vite, ADM).
// Em produção, restrinja para o domínio da sua loja.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-key");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  return next();
});
// Limite maior pra aceitar a foto em base64 do ADM (máx. ~3 MB de imagem)
app.use(express.json({ limit: "5mb" }));
app.use("/uploads", express.static(PASTA_UPLOADS, {
  dotfiles: "deny",
  setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
}));

const erro = (res, status, mensagem) => res.status(status).json({ erro: mensagem });

// Comparação em tempo constante (não vaza a chave pelo tempo de resposta)
const hashChave = (valor) => createHash("sha256").update(String(valor ?? "")).digest();
const HASH_CHAVE_ADMIN = hashChave(CHAVE_ADMIN);
const ehAdmin = (req) => timingSafeEqual(hashChave(req.get("x-admin-key")), HASH_CHAVE_ADMIN);

// Só o site ADM (com a chave certa) passa daqui
const exigirAdmin = (req, res, next) => {
  if (!ehAdmin(req)) {
    return erro(res, 401, "Chave de ADM inválida ou ausente (header x-admin-key).");
  }
  return next();
};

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
  // "Jaquetas", " JAQUETAS " e "jaquetas" filtram igual (slug)
  const slug = typeof categoria === "string" ? slugCategoria(categoria) : "";
  const termo = (typeof busca === "string" ? busca : "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const lista = banco.produtos.filter((p) => {
    if (slug && slugCategoria(p.categoria) !== slug) return false;
    if (!termo) return true;
    const texto = `${p.nome ?? ""} ${p.categoria ?? ""} ${p.descricao ?? ""}`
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
// Categoria nova criada/editada no ADM entra na lista de categorias
const garantirCategoria = (slug) => {
  if (!banco.categorias.some((c) => c.id === slug)) {
    banco.categorias.push({
      id: slug,
      nome: slug.charAt(0).toUpperCase() + slug.slice(1),
      descricao: "Novidades da loja.",
    });
  }
};

app.post("/api/produtos", exigirAdmin, (req, res) => {
  const erros = validarProduto(req.body);
  if (erros.length) return erro(res, 400, erros.join(" "));
  // Id do contador persistido: nunca reutiliza id de produto excluído
  // (pedido antigo guarda o id e apontaria pro produto errado).
  if (!Number.isInteger(banco.proximoProdutoId)) {
    banco.proximoProdutoId = Math.max(0, ...banco.produtos.map((p) => p.id)) + 1;
  }
  const produto = { id: banco.proximoProdutoId++, ...normalizarProduto(req.body) };
  banco.produtos.push(produto);
  garantirCategoria(produto.categoria);
  salvarBanco();
  return res.status(201).json(produto);
});

const editarProduto = (req, res) => {
  const produto = banco.produtos.find((p) => p.id === Number(req.params.id));
  if (!produto) return erro(res, 404, "Produto não encontrado.");
  const erros = validarProduto(req.body, { parcial: true, existente: produto });
  if (erros.length) return erro(res, 400, erros.join(" "));
  Object.assign(produto, normalizarProduto(req.body, produto));
  garantirCategoria(produto.categoria);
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

// Confere a assinatura do arquivo (magic bytes): o tipo declarado
// sozinho aceitava HTML/script disfarçado de imagem.
const assinaturaConfere = (tipo, b) => {
  if (tipo === "image/jpeg") return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (tipo === "image/png") return b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (tipo === "image/gif") return b.length > 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("ascii"));
  if (tipo === "image/webp") return b.length > 12
    && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP";
  return false;
};

app.post("/api/admin/upload", exigirAdmin, (req, res) => {
  const { tipo: tipoBruto, dadosBase64 } = ehObjeto(req.body) ? req.body : {};
  const tipo = typeof tipoBruto === "string" ? tipoBruto.trim().toLowerCase() : "";
  const extensao = TIPOS_IMAGEM[tipo];
  if (!extensao) {
    return erro(res, 400, "Tipo de imagem não aceito. Use JPG, PNG, WEBP ou GIF.");
  }
  // Base64 estrito (Buffer.from ignora caractere inválido calado)
  if (typeof dadosBase64 !== "string" || !dadosBase64
      || dadosBase64.length % 4 !== 0
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(dadosBase64)) {
    return erro(res, 400, "Envie a imagem em dadosBase64 válido.");
  }
  const buffer = Buffer.from(dadosBase64, "base64");
  if (buffer.length === 0 || buffer.length > TAMANHO_MAX_UPLOAD) {
    return erro(res, 400, "Imagem vazia ou maior que 3 MB.");
  }
  if (!assinaturaConfere(tipo, buffer)) {
    return erro(res, 400, "O arquivo não é uma imagem do tipo informado.");
  }
  const nomeArquivo = `produto-${Date.now()}-${randomBytes(4).toString("hex")}.${extensao}`;
  writeFileSync(join(PASTA_UPLOADS, nomeArquivo), buffer);
  const url = `/uploads/${nomeArquivo}`;
  return res.status(201).json({ ok: true, url, caminho: url });
});

// ---------- Cupons ----------
app.post("/api/cupons/validar", (req, res) => {
  const subtotal = ehObjeto(req.body) ? req.body.subtotal : undefined;
  if (typeof subtotal !== "number" || !Number.isFinite(subtotal) || subtotal < 0) {
    return erro(res, 400, "Informe o subtotal da compra.");
  }
  const { cupom, erro: mensagem } = validarCupom(banco, req.body.codigo, subtotal);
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
  const { erros, dados } = validarDadosCupom(req.body);
  if (erros.length) return erro(res, 400, erros.join(" "));
  if (banco.cupons.some((c) => c.codigo === dados.codigo)) {
    return erro(res, 409, `Já existe um cupom ${dados.codigo}.`);
  }
  const cupom = { ...dados, criadoEm: new Date().toISOString() };
  banco.cupons.push(cupom);
  salvarBanco();
  return res.status(201).json(cupom);
});

app.patch("/api/cupons/:codigo", exigirAdmin, (req, res) => {
  const cupom = banco.cupons.find(
    (c) => c.codigo === String(req.params.codigo).toUpperCase()
  );
  if (!cupom) return erro(res, 404, "Cupom não encontrado.");
  // Valida tudo ANTES de mexer: campo inválido não muda os outros
  const { erros, dados } = validarDadosCupom(req.body, { parcial: true });
  if (erros.length) return erro(res, 400, erros.join(" "));
  Object.assign(cupom, dados);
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
    pedido.numero = `NORDZ-${randomInt(100000, 1000000)}`;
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
    itens: (pedido.itens ?? []).map(({ nome, tamanho, quantidade }) => ({ nome, tamanho, quantidade })),
    pagamento: { tipo: pedido.pagamento?.tipo ?? null, parcelas: pedido.pagamento?.parcelas ?? 1 },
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
    // (somando linhas repetidas do mesmo produto+tamanho)
    const necessario = new Map();
    for (const item of pedido.itens ?? []) {
      const chave = `${item.id}|${item.tamanho}`;
      const atual = necessario.get(chave) ?? { ...item, quantidade: 0 };
      atual.quantidade += item.quantidade;
      necessario.set(chave, atual);
    }
    for (const item of necessario.values()) {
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
  const email = ehObjeto(req.body) && typeof req.body.email === "string"
    ? req.body.email.trim().toLowerCase() : "";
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
