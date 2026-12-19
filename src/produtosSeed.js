// Semente do backend: categorias + 10 produtos (19 dez 2026).
// A Jaqueta Puffer Preta (id 1) é o produto real que o Gustavo
// decidiu manter em 18 dez 2026, exatamente como estava. As outras
// 9 peças são NOVAS (pedidas em 19 dez 2026: "mais produtos") —
// o Moletom Hoodie Preto antigo continua FORA (ele disse
// "não precisa" quando foi oferecido recolocar) e os 20 produtos
// de exemplo apagados a pedido dele também não voltam.
// O Render grátis apaga o data/db.json ao reiniciar; com os
// produtos aqui na semente, eles são recriados sozinhos em vez de
// sumirem da loja. Edições feitas no ADM valem até o próximo
// restart do Render — depois disso, preço/estoque voltam aos
// valores desta semente. Banco que já existe (só com a jaqueta)
// recebe as peças faltantes uma única vez na inicialização
// (marcador seedVersao no db.js); depois quem manda é o ADM —
// produto apagado no ADM não ressuscita.
export const CATEGORIAS_SEED = [
  {
    "id": "jaquetas",
    "nome": "Jaquetas",
    "descricao": "Puffers e corta-ventos pra encarar o frio de verdade."
  },
  {
    "id": "moletons",
    "nome": "Moletons",
    "descricao": "Hoodies pesados e fleece térmico, camada base do outfit."
  },
  {
    "id": "calcas",
    "nome": "Calças",
    "descricao": "Cargo, jeans baggy e jogger com modelagem street."
  },
  {
    "id": "tenis",
    "nome": "Tênis",
    "descricao": "Sneakers street pra fechar o outfit — arraste para o lado →"
  },
  {
    "id": "acessorios",
    "nome": "Acessórios",
    "descricao": "Gorros, mochilas e óculos pra fechar o visual ártico."
  }
];

const foto = (id) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=700&q=75`;

export const PRODUTOS_SEED = [
  {
    "id": 1,
    "nome": "Jaqueta Puffer Preta",
    "categoria": "jaquetas",
    "preco": 399.9,
    "precoAntigo": 549.9,
    "descricao": "Puffer preta com enchimento térmico, capuz e bolsos laterais. Peça coringa pro frio.",
    "tamanhos": ["P", "M", "G", "GG"],
    "estoque": { "P": 5, "M": 10, "G": 8, "GG": 4 },
    "imagem": "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=700&q=75",
    "imagens": ["https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=700&q=75"],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 2,
    "nome": "Jaqueta Parka Verde Militar",
    "categoria": "jaquetas",
    "preco": 459.9,
    "precoAntigo": 599.9,
    "descricao": "Parka verde militar com capuz e forro quente. Aguenta o vento e fecha o outfit street.",
    "tamanhos": ["P", "M", "G", "GG"],
    "estoque": { "P": 4, "M": 8, "G": 6, "GG": 3 },
    "imagem": foto("photo-1591047139829-d91aecb6caea"),
    "imagens": [foto("photo-1591047139829-d91aecb6caea"), foto("photo-1520975954732-35dd22299614")],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 3,
    "nome": "Moletom Fleece Grafite",
    "categoria": "moletons",
    "preco": 199.9,
    "precoAntigo": 259.9,
    "descricao": "Fleece grafite macio por dentro, pesado na medida. Camada base perfeita pro frio ártico.",
    "tamanhos": ["P", "M", "G", "GG"],
    "estoque": { "P": 6, "M": 12, "G": 9, "GG": 5 },
    "imagem": foto("photo-1578932750294-f5075e85f44a"),
    "imagens": [foto("photo-1578932750294-f5075e85f44a"), foto("photo-1488161628813-04466f872be2")],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 4,
    "nome": "Camiseta Oversized Branca",
    "categoria": "moletons",
    "preco": 99.9,
    "precoAntigo": 129.9,
    "descricao": "Oversized branca de algodão pesado, caimento solto do jeito street. Combina com tudo.",
    "tamanhos": ["P", "M", "G", "GG"],
    "estoque": { "P": 10, "M": 16, "G": 12, "GG": 6 },
    "imagem": foto("photo-1521572163474-6864f9cf17ab"),
    "imagens": [
      foto("photo-1521572163474-6864f9cf17ab"),
      foto("photo-1576566588028-4147f3842f27"),
      foto("photo-1583743814966-8936f5b7be1a"),
    ],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 5,
    "nome": "Calça Jeans Baggy Azul",
    "categoria": "calcas",
    "preco": 229.9,
    "precoAntigo": 289.9,
    "descricao": "Jeans baggy azul com modelagem larga e barra arrastando no tênis. Street de verdade.",
    "tamanhos": ["P", "M", "G", "GG"],
    "estoque": { "P": 5, "M": 9, "G": 7, "GG": 0 },
    "imagem": foto("photo-1542272604-787c3835535d"),
    "imagens": [
      foto("photo-1542272604-787c3835535d"),
      foto("photo-1541099649105-f69ad21f3246"),
      foto("photo-1475178626620-a4d074967452"),
    ],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 6,
    "nome": "Calça Cargo Preta",
    "categoria": "calcas",
    "preco": 219.9,
    "precoAntigo": 279.9,
    "descricao": "Cargo preta com bolsos laterais e tecido resistente. Bolso pra tudo, estilo pra qualquer rolê.",
    "tamanhos": ["P", "M", "G", "GG"],
    "estoque": { "P": 6, "M": 10, "G": 8, "GG": 4 },
    "imagem": foto("photo-1584865288642-42078afe6942"),
    "imagens": [foto("photo-1584865288642-42078afe6942")],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 7,
    "nome": "Tênis Runner Vermelho",
    "categoria": "tenis",
    "preco": 449.9,
    "precoAntigo": 549.9,
    "descricao": "Runner vermelho com amortecimento macio e visual que chama atenção de longe.",
    "tamanhos": ["38", "39", "40", "41", "42", "43", "44"],
    "estoque": { "38": 3, "39": 5, "40": 8, "41": 7, "42": 0, "43": 4, "44": 2 },
    "imagem": foto("photo-1549298916-b41d501d3772"),
    "imagens": [foto("photo-1549298916-b41d501d3772"), foto("photo-1556906781-9a412961c28c")],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 8,
    "nome": "Tênis Street Branco",
    "categoria": "tenis",
    "preco": 399.9,
    "precoAntigo": 479.9,
    "descricao": "Street branco clean, sola confortável e fácil de combinar com qualquer outfit.",
    "tamanhos": ["38", "39", "40", "41", "42", "43", "44"],
    "estoque": { "38": 4, "39": 6, "40": 9, "41": 8, "42": 6, "43": 3, "44": 2 },
    "imagem": foto("photo-1560343090-f0409e92791a"),
    "imagens": [
      foto("photo-1560343090-f0409e92791a"),
      foto("photo-1608231387042-66d1773070a5"),
      foto("photo-1552346154-21d32810aba3"),
    ],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 9,
    "nome": "Boné Aba Reta Preto",
    "categoria": "acessorios",
    "preco": 89.9,
    "precoAntigo": 119.9,
    "descricao": "Boné aba reta preto com ajuste atrás. O toque final do visual street.",
    "tamanhos": ["Único"],
    "estoque": { "Único": 15 },
    "imagem": foto("photo-1588850561407-ed78c282e89b"),
    "imagens": [foto("photo-1588850561407-ed78c282e89b"), foto("photo-1521369909029-2afed882baee")],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  },
  {
    "id": 10,
    "nome": "Mochila Urban Impermeável",
    "categoria": "acessorios",
    "preco": 269.9,
    "precoAntigo": 329.9,
    "descricao": "Mochila urban impermeável com bolso pra notebook. Chuva nenhuma para seu rolê.",
    "tamanhos": ["Único"],
    "estoque": { "Único": 7 },
    "imagem": foto("photo-1553062407-98eeb64c6a62"),
    "imagens": [foto("photo-1553062407-98eeb64c6a62"), foto("photo-1491637639811-60e2756cc1c7")],
    "avaliacao": 5,
    "avaliacoes": 0,
    "novo": true
  }
];
