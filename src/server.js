// ============================================================
// Backend da NORDZ — Node.js + Express (JavaScript moderno).
//
// Rotas públicas (loja):
//   GET  /api/saude                 health check
//   GET  /api/produtos              lista (?categoria= e ?busca=)
//   GET  /api/produtos/:id          um produto
//   POST /api/cupons/validar        valida cupom { codigo, subtotal }
//   POST /api/pedidos               cria pedido (recalcula tudo)
//   POST /api/pedidos/rastreio      rastreio { numero, contato } (e-mail/telefone da compra)
//   GET  /api/pedidos/:numero       só ADM (sem chave: 404 genérico, não vaza resumo)
//   POST /api/newsletter            salva e-mail { email }
//
// Conta do cliente (token Bearer, ver seção Conta abaixo):
//   POST /api/conta/cadastro        cria conta { nome, email, senha, perguntaSeguranca, respostaSeguranca } -> { token, usuario }
//   POST /api/conta/login           entra { email, senha } -> { token, usuario }
//   GET  /api/conta/me              dados da conta logada -> { usuario }
//   GET  /api/conta/pedidos         pedidos da conta (formato do rastreio)
//   GET/PUT /api/conta/favoritos    favoritos da conta { produtoIds }
//   POST /api/conta/recuperar/pergunta  { email } -> { perguntaSeguranca }
//   POST /api/conta/recuperar       { email, respostaSeguranca, novaSenha } -> { ok }
//   POST /api/conta/recuperar/codigo    { email, codigo, novaSenha } -> { ok } (código do ADM)
//   POST /api/produtos/:id/avise-me { tamanho, email?, nome? } (login opcional)
//
// Rotas do ADM (header x-admin-key, ver README):
//   POST   /api/produtos            adicionar roupa nova
//   PUT/PATCH /api/produtos/:id     editar produto/estoque
//   DELETE /api/produtos/:id        excluir produto
//   GET    /api/pedidos             lista completa de pedidos
//   PATCH  /api/pedidos/:numero/status   mudar status { status, codigoRastreio? }
//   GET/POST /api/cupons            listar/criar cupons
//   PATCH  /api/cupons/:codigo      ativar/desativar/editar
//   DELETE /api/cupons/:codigo      excluir cupom
//   POST   /api/admin/upload        enviar foto (base64) do produto
//   GET    /api/admin/clientes      clientes (sem hashes)
//   POST   /api/admin/clientes/:id/codigo-redefinicao  código temporário (30 min)
//   GET    /api/admin/interessados  lista do "avise-me"
//   DELETE /api/admin/interessados/:id
//   GET    /uploads/<arquivo>       fotos enviadas pelo ADM
//
// Pagamento é SIMULADO. Banco = arquivo JSON local (data/db.json).
// ============================================================
import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import express from "express";
import { PASTA_UPLOADS, carregarBanco, salvarBanco } from "./db.js";
import {
  SENHA_MAXIMA,
  STATUS_PEDIDO,
  contatoConfere,
  ehObjeto,
  emailValido,
  erroNovaSenha,
  hashSenhaValido,
  montarPedido,
  montarRastreio,
  movimentarEstoque,
  normalizarEmail,
  normalizarProduto,
  normalizarRespostaSeguranca,
  pedidoPertenceAoUsuario,
  sanearFavoritos,
  slugCategoria,
  temPerguntaSeguranca,
  usuarioPublico,
  validarCadastro,
  validarCupom,
  validarDadosCupom,
  validarProduto,
} from "./regras.js";

const app = express();
app.disable("x-powered-by");
// Atrás do proxy da hospedagem (Render), req.ip precisa ser o IP do
// cliente (X-Forwarded-For), senão o limite do rastreio viraria um
// balde único pra todo mundo.
app.set("trust proxy", 1);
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
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-key, Authorization");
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

// ---------- Conta do cliente (cadastro/login/token) ----------
// Senha: hash scrypt com salt aleatório por usuário, guardado como
// "scrypt$N$r$p$salt$hash" — senha pura nunca é salva nem devolvida.
const scryptAsync = promisify(scrypt);
const PARAMS_SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const TAMANHO_HASH_SENHA = 64;

const gerarHashSenha = async (senha) => {
  const salt = randomBytes(16);
  const derivada = await scryptAsync(senha, salt, TAMANHO_HASH_SENHA, PARAMS_SCRYPT);
  return [
    "scrypt", PARAMS_SCRYPT.N, PARAMS_SCRYPT.r, PARAMS_SCRYPT.p,
    salt.toString("base64url"), derivada.toString("base64url"),
  ].join("$");
};

// Hash falso (mesmo custo) pra login de e-mail inexistente gastar o
// mesmo tempo do login com senha errada — não dá pra descobrir se
// a conta existe pelo tempo de resposta.
const HASH_SENHA_FALSO = [
  "scrypt", PARAMS_SCRYPT.N, PARAMS_SCRYPT.r, PARAMS_SCRYPT.p,
  Buffer.alloc(16).toString("base64url"),
  Buffer.alloc(TAMANHO_HASH_SENHA).toString("base64url"),
].join("$");

const senhaConfere = async (senha, armazenado) => {
  const alvo = hashSenhaValido(armazenado) ? armazenado : HASH_SENHA_FALSO;
  const [, n, r, p, saltB64, hashB64] = alvo.split("$");
  const esperado = Buffer.from(hashB64, "base64url");
  const derivada = await scryptAsync(senha, Buffer.from(saltB64, "base64url"), esperado.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024,
  });
  return derivada.length === esperado.length && timingSafeEqual(derivada, esperado);
};

// Token de sessão: payload base64url { sub, email, exp } + assinatura
// HMAC-SHA256, expira em 30 dias. Segredo da variável SESSION_SECRET
// ou derivado da chave do ADM (troque uma das duas em produção — com
// a chave padrão de desenvolvimento o token é forjável, igual ao ADM).
const SEGREDO_SESSAO = process.env.SESSION_SECRET
  || createHash("sha256").update(`nordz-sessao:${CHAVE_ADMIN}`).digest();
const DURACAO_TOKEN_SEGUNDOS = 30 * 24 * 60 * 60;

const gerarToken = (usuario) => {
  const payload = {
    sub: usuario.id,
    email: usuario.email,
    // Versão da senha: redefinir a senha sobe a versão e derruba
    // os tokens emitidos antes (sessão antiga não continua válida).
    ver: Number.isInteger(usuario.senhaVersao) ? usuario.senhaVersao : 0,
    exp: Math.floor(Date.now() / 1000) + DURACAO_TOKEN_SEGUNDOS,
  };
  const corpo = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const assinatura = createHmac("sha256", SEGREDO_SESSAO).update(corpo).digest("base64url");
  return `${corpo}.${assinatura}`;
};

// Devolve o usuário do token ou null (formato errado, assinatura
// adulterada, expirado ou conta que não existe mais).
const usuarioDoToken = (token) => {
  if (typeof token !== "string" || token.length > 1024) return null;
  const partes = token.split(".");
  if (partes.length !== 2) return null;
  const [corpo, assinatura] = partes;
  if (!/^[A-Za-z0-9_-]+$/.test(corpo) || !/^[A-Za-z0-9_-]+$/.test(assinatura)) return null;
  const assinaturaRecebida = Buffer.from(assinatura, "base64url");
  const assinaturaEsperada = createHmac("sha256", SEGREDO_SESSAO).update(corpo).digest();
  if (assinaturaRecebida.length !== assinaturaEsperada.length
      || !timingSafeEqual(assinaturaRecebida, assinaturaEsperada)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!ehObjeto(payload) || !Number.isInteger(payload.sub) || payload.sub < 1
      || typeof payload.email !== "string"
      || !Number.isInteger(payload.exp)
      || payload.exp <= Math.floor(Date.now() / 1000)) return null;
  const usuario = banco.usuarios.find((u) => u.id === payload.sub);
  if (!usuario || normalizarEmail(usuario.email) !== normalizarEmail(payload.email)) return null;
  // Token de antes da redefinição de senha (ver menor) não vale
  // mais. Token antigo sem `ver` conta como versão 0.
  const versaoToken = Number.isInteger(payload.ver) ? payload.ver : 0;
  const versaoAtual = Number.isInteger(usuario.senhaVersao) ? usuario.senhaVersao : 0;
  if (versaoToken !== versaoAtual) return null;
  return usuario;
};

const usuarioAutenticado = (req) => {
  const cabecalho = req.get("authorization") ?? "";
  const casamento = /^Bearer[ \t]+([^\s]+)$/i.exec(cabecalho.trim());
  return casamento ? usuarioDoToken(casamento[1]) : null;
};

const exigirLogin = (req, res, next) => {
  const usuario = usuarioAutenticado(req);
  if (!usuario) return erro(res, 401, "Sessão inválida ou expirada. Faça login de novo.");
  req.usuario = usuario;
  return next();
};

app.post("/api/conta/cadastro", async (req, res, next) => {
  try {
    const { erros, dados } = validarCadastro(req.body);
    if (erros.length) return erro(res, 400, erros.join(" "));
    const jaExiste = () => banco.usuarios.some((u) => normalizarEmail(u.email) === dados.email);
    if (jaExiste()) return erro(res, 409, "Este e-mail já tem conta. Faça login.");
    const senhaHash = await gerarHashSenha(dados.senha);
    // Resposta de segurança: só o hash da resposta normalizada
    // (validarCadastro já normalizou) — texto puro nunca é salvo.
    const respostaSegurancaHash = await gerarHashSenha(dados.respostaSeguranca);
    // Confere de novo depois do hash (assíncrono): dois cadastros
    // simultâneos com o mesmo e-mail não criam duas contas.
    if (jaExiste()) return erro(res, 409, "Este e-mail já tem conta. Faça login.");
    if (!Number.isInteger(banco.proximoUsuarioId)
        || banco.proximoUsuarioId <= Math.max(0, ...banco.usuarios.map((u) => u.id))) {
      banco.proximoUsuarioId = Math.max(0, ...banco.usuarios.map((u) => u.id)) + 1;
    }
    const usuario = {
      id: banco.proximoUsuarioId++,
      nome: dados.nome,
      email: dados.email,
      senhaHash,
      perguntaSeguranca: dados.perguntaSeguranca,
      respostaSegurancaHash,
      codigoRedefinicao: null,
      favoritos: [],
      senhaVersao: 0,
      criadoEm: new Date().toISOString(),
    };
    banco.usuarios.push(usuario);
    salvarBanco();
    return res.status(201).json({ token: gerarToken(usuario), usuario: usuarioPublico(usuario) });
  } catch (err) {
    return next(err);
  }
});

// Limite anti-força-bruta: 10 logins que FALHARAM em 10 minutos por
// IP+e-mail -> 429. Acerto limpa o contador daquela combinação.
const LIMITE_FALHAS_LOGIN = 10;
const JANELA_LOGIN_MS = 10 * 60 * 1000;
const falhasLogin = new Map(); // "ip|email" -> [timestamps das falhas]
const falhasLoginRecentes = (chave, agora) => {
  const recentes = (falhasLogin.get(chave) ?? []).filter((t) => agora - t < JANELA_LOGIN_MS);
  if (recentes.length) falhasLogin.set(chave, recentes);
  else falhasLogin.delete(chave);
  return recentes;
};

app.post("/api/conta/login", async (req, res, next) => {
  try {
    const corpo = ehObjeto(req.body) ? req.body : {};
    const email = normalizarEmail(corpo.email);
    const senha = typeof corpo.senha === "string" ? corpo.senha : "";
    const chave = `${req.ip ?? "desconhecido"}|${email.slice(0, 254)}`;
    const agora = Date.now();
    if (falhasLogin.size > 10000) { // não deixa o mapa crescer sem fim
      for (const outra of falhasLogin.keys()) falhasLoginRecentes(outra, agora);
    }
    if (falhasLoginRecentes(chave, agora).length >= LIMITE_FALHAS_LOGIN) {
      res.setHeader("Retry-After", String(Math.ceil(JANELA_LOGIN_MS / 1000)));
      return erro(res, 429, "Muitas tentativas de login. Aguarde alguns minutos e tente de novo.");
    }
    const usuario = emailValido(email)
      ? banco.usuarios.find((u) => normalizarEmail(u.email) === email)
      : undefined;
    // Confere sempre (hash falso se a conta não existe) e devolve o
    // MESMO erro genérico: não revela se o e-mail tem conta.
    const confere = await senhaConfere(
      senha.slice(0, SENHA_MAXIMA),
      usuario ? usuario.senhaHash : HASH_SENHA_FALSO
    );
    if (!usuario || !senha || senha.length > SENHA_MAXIMA || !confere) {
      falhasLogin.set(chave, [...falhasLoginRecentes(chave, agora), agora]);
      return erro(res, 401, "E-mail ou senha incorretos.");
    }
    falhasLogin.delete(chave);
    return res.json({ token: gerarToken(usuario), usuario: usuarioPublico(usuario) });
  } catch (err) {
    return next(err);
  }
});

app.get("/api/conta/me", exigirLogin, (req, res) => {
  res.json({ usuario: usuarioPublico(req.usuario) });
});

// Só os pedidos da conta (feitos logado ou antigos com o mesmo
// e-mail), mais recentes primeiro, no mesmo formato resumido do
// rastreio — sem dados pessoais nem pedidos de outros clientes.
app.get("/api/conta/pedidos", exigirLogin, (req, res) => {
  const pedidos = banco.pedidos
    .filter((pedido) => pedidoPertenceAoUsuario(pedido, req.usuario))
    .reverse()
    .map((pedido) => montarRastreio(pedido));
  res.json({ pedidos });
});

// ---------- Favoritos da conta ----------
app.get("/api/conta/favoritos", exigirLogin, (req, res) => {
  // Só produto que ainda existe (excluído no ADM sai da lista)
  res.json({ produtoIds: sanearFavoritos(req.usuario.favoritos, banco.produtos) });
});

app.put("/api/conta/favoritos", exigirLogin, (req, res) => {
  const corpo = ehObjeto(req.body) ? req.body : {};
  if (!Array.isArray(corpo.produtoIds)) {
    return erro(res, 400, "Envie produtoIds como uma lista de ids.");
  }
  // Só ids existentes, sem duplicar, máx. 200 (sanearFavoritos)
  req.usuario.favoritos = sanearFavoritos(corpo.produtoIds, banco.produtos);
  salvarBanco();
  return res.json({ produtoIds: [...req.usuario.favoritos] });
});

// ---------- Recuperação de senha ----------
// Limitador genérico de tentativas em janela deslizante (memória;
// restart zera, igual ao limite de login/rastreio).
const limitadorTentativas = (limite, janelaMs) => {
  const mapa = new Map(); // chave -> [timestamps]
  const recentes = (chave, agora) => {
    const lista = (mapa.get(chave) ?? []).filter((t) => agora - t < janelaMs);
    if (lista.length) mapa.set(chave, lista);
    else mapa.delete(chave);
    return lista;
  };
  return {
    janelaMs,
    excedido: (chave, agora) => {
      if (mapa.size > 10000) { // não deixa o mapa crescer sem fim
        for (const outra of mapa.keys()) recentes(outra, agora);
      }
      return recentes(chave, agora).length >= limite;
    },
    registrar: (chave, agora) => mapa.set(chave, [...recentes(chave, agora), agora]),
    limpar: (chave) => mapa.delete(chave),
  };
};
const responder429 = (res, limitador, mensagem) => {
  res.setHeader("Retry-After", String(Math.ceil(limitador.janelaMs / 1000)));
  return erro(res, 429, mensagem);
};
const buscarUsuarioPorEmail = (email) => (emailValido(email)
  ? banco.usuarios.find((u) => normalizarEmail(u.email) === email)
  : undefined);

// Redefine a senha: hash novo, código pendente invalidado e
// versão da senha sobe (tokens antigos param de valer).
const redefinirSenha = async (usuario, novaSenha) => {
  usuario.senhaHash = await gerarHashSenha(novaSenha);
  usuario.codigoRedefinicao = null;
  usuario.senhaVersao = (Number.isInteger(usuario.senhaVersao) ? usuario.senhaVersao : 0) + 1;
  salvarBanco();
};

// Pergunta de segurança do e-mail. Conta inexistente, sem pergunta
// (antiga) e e-mail inválido devolvem o MESMO 404 genérico — não
// dá pra descobrir se o e-mail tem conta. Limite por IP contra
// varredura de e-mails.
const limitePergunta = limitadorTentativas(20, 15 * 60 * 1000);
app.post("/api/conta/recuperar/pergunta", (req, res) => {
  const ip = req.ip ?? "desconhecido";
  const agora = Date.now();
  if (limitePergunta.excedido(ip, agora)) {
    return responder429(res, limitePergunta,
      "Muitas tentativas de recuperação. Aguarde alguns minutos e tente de novo.");
  }
  limitePergunta.registrar(ip, agora);
  const corpo = ehObjeto(req.body) ? req.body : {};
  const usuario = buscarUsuarioPorEmail(normalizarEmail(corpo.email));
  if (!usuario || !temPerguntaSeguranca(usuario)) {
    return erro(res, 404, "Não encontramos uma conta com recuperação ativa para esse e-mail.");
  }
  return res.json({ perguntaSeguranca: usuario.perguntaSeguranca.trim() });
});

// Redefinir respondendo a pergunta. Erro genérico (não revela se o
// e-mail existe), conferência sempre com custo de hash (falso se a
// conta não tem pergunta) e limite de 5 falhas em 15 min por
// IP+e-mail. Senha nova inválida é 400 antes de conferir a
// resposta (mesmo erro pra qualquer e-mail, sem virar oráculo).
const limiteRecuperar = limitadorTentativas(5, 15 * 60 * 1000);
app.post("/api/conta/recuperar", async (req, res, next) => {
  try {
    const corpo = ehObjeto(req.body) ? req.body : {};
    const email = normalizarEmail(corpo.email);
    const erroSenha = erroNovaSenha(corpo.novaSenha);
    if (erroSenha) return erro(res, 400, erroSenha);
    const chave = `${req.ip ?? "desconhecido"}|${email.slice(0, 254)}`;
    const agora = Date.now();
    if (limiteRecuperar.excedido(chave, agora)) {
      return responder429(res, limiteRecuperar,
        "Muitas tentativas de recuperação. Aguarde alguns minutos e tente de novo.");
    }
    const usuario = buscarUsuarioPorEmail(email);
    const resposta = normalizarRespostaSeguranca(corpo.respostaSeguranca);
    const confereHash = await senhaConfere(
      resposta.slice(0, 200),
      usuario && temPerguntaSeguranca(usuario)
        ? usuario.respostaSegurancaHash : HASH_SENHA_FALSO
    );
    const confere = Boolean(usuario) && temPerguntaSeguranca(usuario)
      && resposta.length >= 3 && resposta.length <= 200 && confereHash;
    if (!confere) {
      limiteRecuperar.registrar(chave, agora);
      return erro(res, 401, "E-mail ou resposta incorretos.");
    }
    limiteRecuperar.limpar(chave);
    await redefinirSenha(usuario, corpo.novaSenha); // invalida código pendente
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Redefinir com o código temporário gerado pelo ADM (6 dígitos,
// 30 min, uso único, guardado só como hash). Erro genérico e o
// mesmo limite de 5 falhas em 15 min por IP+e-mail.
const limiteCodigo = limitadorTentativas(5, 15 * 60 * 1000);
app.post("/api/conta/recuperar/codigo", async (req, res, next) => {
  try {
    const corpo = ehObjeto(req.body) ? req.body : {};
    const email = normalizarEmail(corpo.email);
    const erroSenha = erroNovaSenha(corpo.novaSenha);
    if (erroSenha) return erro(res, 400, erroSenha);
    const chave = `${req.ip ?? "desconhecido"}|${email.slice(0, 254)}`;
    const agora = Date.now();
    if (limiteCodigo.excedido(chave, agora)) {
      return responder429(res, limiteCodigo,
        "Muitas tentativas de recuperação. Aguarde alguns minutos e tente de novo.");
    }
    const codigo = typeof corpo.codigo === "number"
      ? String(corpo.codigo)
      : typeof corpo.codigo === "string" ? corpo.codigo.trim() : "";
    const usuario = buscarUsuarioPorEmail(email);
    const pendente = usuario && ehObjeto(usuario.codigoRedefinicao)
      && hashSenhaValido(usuario.codigoRedefinicao.hash)
      ? usuario.codigoRedefinicao : null;
    const confereHash = await senhaConfere(
      codigo.slice(0, 32),
      pendente ? pendente.hash : HASH_SENHA_FALSO
    );
    const expirado = pendente
      && !(Date.parse(pendente.expiraEm) > agora);
    const confere = Boolean(usuario) && Boolean(pendente) && !expirado
      && /^\d{6}$/.test(codigo) && confereHash;
    if (!confere) {
      if (usuario && expirado) { // código vencido não fica pendente
        usuario.codigoRedefinicao = null;
        salvarBanco();
      }
      limiteCodigo.registrar(chave, agora);
      return erro(res, 401, "E-mail ou código incorretos.");
    }
    limiteCodigo.limpar(chave);
    await redefinirSenha(usuario, corpo.novaSenha); // uso único: apaga o código
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---------- Clientes (ADM) ----------
// Lista sem nenhum hash: só o que o ADM precisa pra gerar código
// de redefinição pra quem perdeu a senha (ex.: conta antiga, sem
// pergunta de segurança).
app.get("/api/admin/clientes", exigirAdmin, (_req, res) => {
  res.json(banco.usuarios.map((u) => ({
    id: u.id,
    nome: u.nome,
    email: normalizarEmail(u.email),
    temPerguntaSeguranca: temPerguntaSeguranca(u),
    criadoEm: u.criadoEm ?? null,
  })));
});

app.post("/api/admin/clientes/:id/codigo-redefinicao", exigirAdmin, async (req, res, next) => {
  try {
    const usuario = banco.usuarios.find((u) => u.id === Number(req.params.id));
    if (!usuario) return erro(res, 404, "Cliente não encontrado.");
    const codigo = String(randomInt(0, 1000000)).padStart(6, "0");
    const expiraEm = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    // Só o hash fica guardado; gerar outro substitui o anterior.
    usuario.codigoRedefinicao = { hash: await gerarHashSenha(codigo), expiraEm };
    salvarBanco();
    return res.json({ codigo, expiraEm });
  } catch (err) {
    return next(err);
  }
});

// ---------- "Avise-me" (interesse em tamanho) ----------
// Login opcional: com token válido, e-mail/nome vêm da conta (o do
// corpo é ignorado); sem login, exige e-mail válido. Aceita
// qualquer tamanho que o produto tem, esgotado ou não.
const limiteAviseMe = limitadorTentativas(30, 15 * 60 * 1000);
app.post("/api/produtos/:id/avise-me", (req, res) => {
  const ip = req.ip ?? "desconhecido";
  const agora = Date.now();
  if (limiteAviseMe.excedido(ip, agora)) {
    return responder429(res, limiteAviseMe,
      "Muitos pedidos de aviso. Aguarde alguns minutos e tente de novo.");
  }
  limiteAviseMe.registrar(ip, agora);
  const produto = banco.produtos.find((p) => p.id === Number(req.params.id));
  if (!produto) return erro(res, 404, "Produto não encontrado.");
  const corpo = ehObjeto(req.body) ? req.body : {};
  const tamanhoPedido = typeof corpo.tamanho === "string" ? corpo.tamanho.trim() : "";
  // Tamanho canônico do produto ("m"/" ÚNICO " acham "M"/"Único")
  const tamanho = (Array.isArray(produto.tamanhos) ? produto.tamanhos : [])
    .find((t) => t.toLowerCase() === tamanhoPedido.toLowerCase());
  if (!tamanho) return erro(res, 400, `${produto.nome} não tem o tamanho ${tamanhoPedido || "(vazio)"}.`);
  const usuario = usuarioAutenticado(req);
  let email;
  let nome;
  if (usuario) {
    email = normalizarEmail(usuario.email);
    nome = usuario.nome;
  } else {
    email = normalizarEmail(corpo.email);
    if (!emailValido(email)) return erro(res, 400, "Digite um e-mail válido para avisarmos você.");
    if (corpo.nome !== undefined && corpo.nome !== null
        && (typeof corpo.nome !== "string" || corpo.nome.trim().length > 120)) {
      return erro(res, 400, "Nome precisa ser texto de até 120 caracteres.");
    }
    nome = typeof corpo.nome === "string" && corpo.nome.trim() ? corpo.nome.trim() : null;
  }
  if (!Array.isArray(banco.interessados)) banco.interessados = [];
  const jaEstava = banco.interessados.some((i) =>
    i.produtoId === produto.id && i.tamanho === tamanho
    && normalizarEmail(i.email) === email);
  if (jaEstava) return res.json({ ok: true, jaEstava: true });
  if (!Number.isInteger(banco.proximoInteressadoId)
      || banco.proximoInteressadoId <= Math.max(0, ...banco.interessados.map((i) => i.id))) {
    banco.proximoInteressadoId = Math.max(0, ...banco.interessados.map((i) => i.id)) + 1;
  }
  banco.interessados.push({
    id: banco.proximoInteressadoId++,
    produtoId: produto.id,
    produtoNome: produto.nome,
    tamanho,
    email,
    nome,
    usuarioId: usuario ? usuario.id : null,
    criadoEm: new Date().toISOString(),
  });
  salvarBanco();
  return res.json({ ok: true, jaEstava: false });
});

app.get("/api/admin/interessados", exigirAdmin, (_req, res) => {
  const lista = Array.isArray(banco.interessados) ? banco.interessados : [];
  res.json([...lista].reverse()); // mais recentes primeiro
});

app.delete("/api/admin/interessados/:id", exigirAdmin, (req, res) => {
  const lista = Array.isArray(banco.interessados) ? banco.interessados : [];
  const indice = lista.findIndex((i) => i.id === Number(req.params.id));
  if (indice < 0) return erro(res, 404, "Interessado não encontrado.");
  lista.splice(indice, 1);
  banco.interessados = lista;
  salvarBanco();
  return res.json({ ok: true });
});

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
  // Compra logada fica ligada à conta; token inválido/expirado é
  // ignorado (não quebra a compra de quem está sem sessão).
  const usuario = usuarioAutenticado(req);
  if (usuario) pedido.usuarioId = usuario.id;
  movimentarEstoque(banco, pedido, -1); // baixa o estoque
  banco.pedidos.push(pedido);
  salvarBanco();
  return res.status(201).json(pedido);
});

// Lista completa: só o ADM (a loja não precisa ver pedidos dos outros)
app.get("/api/pedidos", exigirAdmin, (_req, res) => {
  res.json([...banco.pedidos].reverse()); // mais recentes primeiro
});

// Busca tolerante a caixa/espaço (" nordz-123456 " acha o pedido)
const buscarPedido = (numero) => {
  if (typeof numero !== "string") return undefined;
  const alvo = numero.trim().toUpperCase();
  if (!alvo || alvo.length > 50) return undefined;
  return banco.pedidos.find((p) => p.numero.toUpperCase() === alvo);
};

// Rastreio público: exige o número + o e-mail ou telefone da compra.
// Número inexistente, contato errado e entrada inválida devolvem o
// MESMO 404 genérico — não dá pra descobrir se o pedido existe nem
// pescar dados de compra alheia só com o número.
const ERRO_RASTREIO =
  "Pedido não encontrado. Confira o número do pedido e o e-mail ou telefone da compra.";

// Limite simples anti-varredura: 30 tentativas que FALHARAM em
// 10 minutos por IP -> 429 (acerto não conta; uso normal não bate).
const LIMITE_FALHAS_RASTREIO = 30;
const JANELA_RASTREIO_MS = 10 * 60 * 1000;
const falhasRastreio = new Map(); // ip -> [timestamps das falhas]
const falhasRecentes = (ip, agora) => {
  const recentes = (falhasRastreio.get(ip) ?? []).filter((t) => agora - t < JANELA_RASTREIO_MS);
  if (recentes.length) falhasRastreio.set(ip, recentes);
  else falhasRastreio.delete(ip);
  return recentes;
};

app.post("/api/pedidos/rastreio", (req, res) => {
  const ip = req.ip ?? "desconhecido";
  const agora = Date.now();
  if (falhasRastreio.size > 10000) { // não deixa o mapa crescer sem fim
    for (const chave of falhasRastreio.keys()) falhasRecentes(chave, agora);
  }
  if (falhasRecentes(ip, agora).length >= LIMITE_FALHAS_RASTREIO) {
    res.setHeader("Retry-After", String(Math.ceil(JANELA_RASTREIO_MS / 1000)));
    return erro(res, 429, "Muitas tentativas de rastreio. Aguarde alguns minutos e tente de novo.");
  }
  const corpo = ehObjeto(req.body) ? req.body : {};
  const pedido = buscarPedido(corpo.numero);
  if (!pedido || !contatoConfere(pedido, corpo.contato)) {
    falhasRastreio.set(ip, [...falhasRecentes(ip, agora), agora]);
    return erro(res, 404, ERRO_RASTREIO);
  }
  return res.json(montarRastreio(pedido));
});

app.get("/api/pedidos/:numero", (req, res) => {
  // Sem a chave do ADM não vaza nem resumo: mesmo 404 genérico do
  // rastreio, exista o pedido ou não. Cliente usa POST /rastreio
  // provando o contato da compra; ADM (x-admin-key) vê tudo.
  if (!ehAdmin(req)) return erro(res, 404, ERRO_RASTREIO);
  const pedido = buscarPedido(req.params.numero);
  if (!pedido) return erro(res, 404, "Pedido não encontrado.");
  return res.json(pedido);
});

app.patch("/api/pedidos/:numero/status", exigirAdmin, (req, res) => {
  const pedido = buscarPedido(req.params.numero);
  if (!pedido) return erro(res, 404, "Pedido não encontrado.");
  const corpo = ehObjeto(req.body) ? req.body : {};
  const novoStatus = String(corpo.status ?? "");
  if (!STATUS_PEDIDO.includes(novoStatus)) {
    return erro(res, 400, `Status inválido. Use: ${STATUS_PEDIDO.join(", ")}.`);
  }
  // Código de rastreio (opcional): string de até 60 chars; "" ou
  // null limpa; tipo errado é 400. Valida ANTES de mexer em estoque/
  // status — pedido inválido não muda nada.
  const temCodigo = corpo.codigoRastreio !== undefined;
  let novoCodigo = pedido.codigoRastreio ?? null;
  if (temCodigo) {
    if (corpo.codigoRastreio !== null && typeof corpo.codigoRastreio !== "string") {
      return erro(res, 400, "Código de rastreio precisa ser texto (ou vazio pra limpar).");
    }
    novoCodigo = typeof corpo.codigoRastreio === "string" && corpo.codigoRastreio.trim()
      ? corpo.codigoRastreio.trim()
      : null;
    if (novoCodigo && novoCodigo.length > 60) {
      return erro(res, 400, "Código de rastreio precisa ter até 60 caracteres.");
    }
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
  // Histórico do rastreio: só mudança de status entra (mesmo status
  // só atualizando o código não duplica). Pedido antigo sem histórico
  // ganha o "recebido" da criação antes da nova entrada.
  const mudouStatus = novoStatus !== pedido.status;
  const mudouCodigo = temCodigo && novoCodigo !== (pedido.codigoRastreio ?? null);
  if (mudouStatus || mudouCodigo) {
    const agora = new Date().toISOString();
    if (mudouStatus) {
      if (!Array.isArray(pedido.historicoStatus)) pedido.historicoStatus = [];
      if (pedido.historicoStatus.length === 0 && pedido.criadoEm) {
        pedido.historicoStatus.push({ status: "recebido", em: pedido.criadoEm });
      }
      pedido.historicoStatus.push({ status: novoStatus, em: agora });
      pedido.status = novoStatus;
    }
    if (temCodigo) pedido.codigoRastreio = novoCodigo;
    pedido.atualizadoEm = agora;
  }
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
