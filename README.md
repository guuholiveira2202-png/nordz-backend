# NORDZ — Backend

API da loja NORDZ em **Node.js + Express** (JavaScript moderno, comentários
em português): produtos com estoque por tamanho, pedidos, cupons, upload de
foto e painel ADM. Pagamento **simulado** — nenhum gateway real é chamado.

## Como rodar

```bash
cd backend
npm install
npm start
```

- Porta **3333** (mude com a variável `PORT`).
- Teste rápido: `http://localhost:3333/api/saude`
- Na primeira execução cria `data/db.json` semeado com as categorias,
  **nenhum produto** (a loja nasce vazia; as roupas entram pelo ADM),
  o cupom `BEMVINDO10` (10% OFF) e listas vazias.
- Desenvolvimento com reinício automático: `npm run dev`.

## Chave do ADM

As rotas de administração pedem o header **`x-admin-key`**.

- Desenvolvimento local: o padrão é **`nordz-admin`**.
- Produção: defina a variável de ambiente **`ADMIN_KEY`** com uma chave
  sua e forte. É uma proteção simples, de estudo — pra produção de
  verdade use autenticação de usuário (login/senha com hash, JWT etc.).

## Rotas

### Públicas (loja)

| Rota | Descrição |
|---|---|
| `GET /api/saude` | Health check |
| `GET /api/produtos?categoria=jaquetas&busca=puffer` | Lista produtos (filtros opcionais, busca sem acento) |
| `GET /api/produtos/:id` | Um produto |
| `POST /api/cupons/validar` | `{ "codigo": "BEMVINDO10", "subtotal": 400 }` → `{ ok, descontoPct, desconto }` ou erro |
| `POST /api/pedidos` | Cria pedido (ver abaixo) |
| `GET /api/pedidos/:numero` | Status/resumo do pedido (sem dados pessoais; com `x-admin-key`, pedido completo) |
| `POST /api/newsletter` | `{ "email": "voce@email.com" }` |
| `GET /uploads/<arquivo>` | Fotos enviadas pelo ADM |

### ADM (header `x-admin-key`)

| Rota | Descrição |
|---|---|
| `POST /api/produtos` | Adicionar roupa nova |
| `PUT`/`PATCH /api/produtos/:id` | Editar produto/estoque |
| `DELETE /api/produtos/:id` | Excluir produto |
| `GET /api/pedidos` | Lista completa (mais recentes primeiro) |
| `PATCH /api/pedidos/:numero/status` | `{ "status": "pago" }` — recebido, pago, enviado, entregue, cancelado (cancelar devolve o estoque) |
| `GET /api/cupons` | Listar cupons |
| `POST /api/cupons` | Criar cupom `{ codigo, descontoPct, validade?, minimo? }` |
| `PATCH /api/cupons/:codigo` | Ativar/desativar/editar |
| `DELETE /api/cupons/:codigo` | Excluir cupom |
| `POST /api/admin/upload` | Foto do produto em base64 `{ nomeArquivo, tipo, dadosBase64 }` (JPG/PNG/WEBP/GIF, até 3 MB) → `{ url: "/uploads/..." }` |

### Exemplo: criar pedido

O servidor **recalcula tudo** (subtotal, cupom, desconto Pix de 5%, frete,
total), valida e **baixa o estoque** — nunca confia nos valores do cliente.

```bash
curl -X POST http://localhost:3333/api/pedidos \
  -H "Content-Type: application/json" \
  -d '{
    "itens": [{ "id": 1, "tamanho": "M", "quantidade": 1 }],
    "cupom": "BEMVINDO10",
    "dados": { "nome": "Gustavo", "email": "voce@email.com", "telefone": "(11) 99999-0000" },
    "entrega": { "cep": "06600-000", "endereco": "Rua Exemplo", "numero": "100",
                 "bairro": "Centro", "cidade": "Itapevi", "uf": "SP", "freteId": "padrao" },
    "pagamento": { "tipo": "pix", "parcelas": 1 }
  }'
```

Resposta `201` com o pedido completo (número, totais recalculados, código
Pix/boleto simulado, prazo). Erros voltam `{ "erro": "mensagem" }` com
status 400 (validação) ou 409 (sem estoque).

Frete: padrão R$ 19,90 (**grátis a partir de R$ 299** depois do cupom),
expresso R$ 34,90, retirada grátis. Cartão: 1x–10x sem juros, parcela
mínima de R$ 20.

### Exemplo: adicionar roupa (ADM)

```bash
curl -X POST http://localhost:3333/api/produtos \
  -H "Content-Type: application/json" -H "x-admin-key: nordz-admin" \
  -d '{
    "nome": "Puffer Nova", "categoria": "jaquetas", "preco": 399.9,
    "precoAntigo": 499.9, "descricao": "Descrição da peça.",
    "tamanhos": ["P", "M", "G"], "estoque": { "P": 5, "M": 10, "G": 3 },
    "imagem": "https://exemplo.com/foto.jpg", "avaliacao": 5, "novo": true
  }'
```

## Estrutura

```
backend/
  package.json
  src/
    server.js         rotas Express (públicas + ADM) e CORS
    regras.js         preços, frete, Pix, parcelas, cupons, estoque, validações
    db.js             banco em arquivo JSON (cria/semeia na 1ª execução)
    produtosSeed.js   categorias iniciais (sem produtos de exemplo)
  data/
    db.json           criado na 1ª execução (ignorado pelo git)
    db.example.json   exemplo do formato do banco
  uploads/            fotos do ADM (ignoradas pelo git)
```

## Publicar (depois)

GitHub Pages **não roda servidor Node**. Publique este backend numa
hospedagem tipo **Render** ou **Railway**:

1. Suba a pasta `backend/` num repositório GitHub.
2. Na hospedagem: comando de start `npm start`, variável `ADMIN_KEY` com
   uma chave forte (a `PORT` a hospedagem define sozinha).
3. No frontend, troque a constante `URL_BACKEND` pela URL pública.

⚠️ **Limites desta versão (estudo/portfólio):** banco em arquivo JSON
(não aguenta muitos acessos simultâneos e some em hospedagens sem disco
persistente), chave de ADM simples, CORS aberto e pagamento simulado.
Pra produção de verdade: banco de verdade (Postgres), autenticação,
gateway de pagamento (Mercado Pago, Stripe etc.) e HTTPS.
