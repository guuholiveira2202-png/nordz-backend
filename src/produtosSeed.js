// Semente do backend: categorias + o produto real que o Gustavo
// decidiu manter (18 dez 2026). Os 20 produtos de exemplo foram
// apagados a pedido dele, e o Moletom Hoodie Preto NÃO volta
// (ele disse "não precisa" quando foi oferecido recolocar).
// O Render grátis apaga o data/db.json ao reiniciar; com a jaqueta
// aqui na semente, ela é recriada sozinha em vez de sumir da loja.
// Edições feitas no ADM valem até o próximo restart do Render —
// depois disso, preço/estoque voltam aos valores desta semente.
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

// Único produto real mantido pelo Gustavo (conferido no ar em
// 18 dez 2026). Novas roupas continuam entrando pelo ADM.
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
  }
];
