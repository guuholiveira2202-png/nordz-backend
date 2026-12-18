// Produtos iniciais (semente) do backend — os mesmos 20 da loja,
// com estoque inicial por tamanho. Na primeira execução eles são
// gravados em data/db.json; depois quem manda é o db.json (ADM).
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

export const PRODUTOS_SEED = [
  {
    "id": 1,
    "nome": "Puffer Aurora Prateada",
    "categoria": "jaquetas",
    "preco": 549.9,
    "precoAntigo": 749.9,
    "avaliacao": 4.9,
    "avaliacoes": 412,
    "novo": true,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1544923246-77307dd654cb?auto=format&fit=crop&w=900&q=80",
    "descricao": "Puffer volumosa com enchimento térmico, capuz removível e acabamento prateado fosco. A peça principal da Coleção Ártica 01.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 2,
    "nome": "Puffer Stealth Preta",
    "categoria": "jaquetas",
    "preco": 499.9,
    "precoAntigo": 649.9,
    "avaliacao": 4.8,
    "avaliacoes": 364,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=900&q=80",
    "descricao": "Preta, pesada e impermeável. Zíperes selados, bolsos internos e gola alta contra o vento.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 3,
    "nome": "Jaqueta Corta-Vento Glacier",
    "categoria": "jaquetas",
    "preco": 329.9,
    "precoAntigo": 429.9,
    "avaliacao": 4.7,
    "avaliacoes": 198,
    "novo": true,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1551537482-f2075a1d41f2?auto=format&fit=crop&w=900&q=80",
    "descricao": "Tecido técnico leve que corta o vento e repele garoa, com capuz ajustável e barra com elástico.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 4,
    "nome": "Parka Polar Off-White",
    "categoria": "jaquetas",
    "preco": 599.9,
    "precoAntigo": null,
    "avaliacao": 4.9,
    "avaliacoes": 156,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=900&q=80",
    "descricao": "Parka longa off-white com forro felpado e cintura marcada. Feita pra neve da cidade.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 5,
    "nome": "Hoodie Heavy Azul-Gelo",
    "categoria": "moletons",
    "preco": 249.9,
    "precoAntigo": 329.9,
    "avaliacao": 4.9,
    "avaliacoes": 458,
    "novo": true,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=80",
    "descricao": "Gramatura heavy 400g, capuz duplo e bolso canguru. A camada que segura o frio por baixo da puffer.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 6,
    "nome": "Moletom Fleece Térmico Cinza",
    "categoria": "moletons",
    "preco": 199.9,
    "precoAntigo": 259.9,
    "avaliacao": 4.8,
    "avaliacoes": 267,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=900&q=80",
    "descricao": "Fleece térmico macio com gola alta e punhos canelados. Esquenta sem pesar.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 7,
    "nome": "Camiseta Oversized Preta",
    "categoria": "moletons",
    "preco": 99.9,
    "precoAntigo": 139.9,
    "avaliacao": 4.8,
    "avaliacoes": 689,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1503341504253-dff4815485f1?auto=format&fit=crop&w=900&q=80",
    "descricao": "Algodão pesado 220g, ombro caído e gola reforçada. A base de qualquer outfit street.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 8,
    "nome": "Camiseta Graphic Montanha",
    "categoria": "moletons",
    "preco": 109.9,
    "precoAntigo": null,
    "avaliacao": 4.7,
    "avaliacoes": 238,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=900&q=80",
    "descricao": "Estampa de montanha nas costas em silk de alta definição que não racha na lavagem.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 9,
    "nome": "Calça Cargo Preta",
    "categoria": "calcas",
    "preco": 219.9,
    "precoAntigo": 289.9,
    "avaliacao": 4.8,
    "avaliacoes": 364,
    "novo": true,
    "tamanhos": [
      "38",
      "40",
      "42",
      "44",
      "46"
    ],
    "imagem": "https://images.unsplash.com/photo-1517438476312-10d79c077509?auto=format&fit=crop&w=900&q=80",
    "descricao": "Seis bolsos, barra ajustável e tecido ripstop resistente. A cargo que combina com qualquer bota.",
    "estoque": {
      "38": 7,
      "40": 7,
      "42": 7,
      "44": 3,
      "46": 7
    }
  },
  {
    "id": 10,
    "nome": "Calça Jeans Baggy Azul",
    "categoria": "calcas",
    "preco": 229.9,
    "precoAntigo": 299.9,
    "avaliacao": 4.7,
    "avaliacoes": 289,
    "tamanhos": [
      "38",
      "40",
      "42",
      "44",
      "46"
    ],
    "imagem": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=80",
    "descricao": "Modelagem baggy anos 2000, jeans 100% algodão sem elastano e lavagem média.",
    "estoque": {
      "38": 7,
      "40": 7,
      "42": 7,
      "44": 3,
      "46": 7
    }
  },
  {
    "id": 11,
    "nome": "Calça Jogger Fleece",
    "categoria": "calcas",
    "preco": 169.9,
    "precoAntigo": 219.9,
    "avaliacao": 4.6,
    "avaliacoes": 198,
    "tamanhos": [
      "P",
      "M",
      "G",
      "GG"
    ],
    "imagem": "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=80",
    "descricao": "Fleece felpado com punho na barra e cordão na cintura. Conforto térmico pra todo dia.",
    "estoque": {
      "P": 8,
      "M": 12,
      "G": 10,
      "GG": 6
    }
  },
  {
    "id": 12,
    "nome": "Bermuda Cargo Sarja",
    "categoria": "calcas",
    "preco": 139.9,
    "precoAntigo": null,
    "avaliacao": 4.7,
    "avaliacoes": 143,
    "tamanhos": [
      "38",
      "40",
      "42",
      "44",
      "46"
    ],
    "imagem": "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?auto=format&fit=crop&w=900&q=80",
    "descricao": "Sarja leve com bolsos laterais e comprimento acima do joelho, pra quando o frio dá trégua.",
    "estoque": {
      "38": 7,
      "40": 7,
      "42": 7,
      "44": 3,
      "46": 7
    }
  },
  {
    "id": 17,
    "nome": "Tênis Runner Vermelho",
    "categoria": "tenis",
    "preco": 449.9,
    "precoAntigo": 599.9,
    "avaliacao": 4.9,
    "avaliacoes": 512,
    "novo": true,
    "tamanhos": [
      "34",
      "35",
      "36",
      "37",
      "38",
      "39",
      "40",
      "41",
      "42",
      "43",
      "44",
      "45"
    ],
    "imagem": "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=80",
    "descricao": "Runner leve com amortecimento responsivo e cabedal respirável. O tênis que chama atenção no outfit.",
    "estoque": {
      "34": 3,
      "35": 3,
      "36": 7,
      "37": 7,
      "38": 7,
      "39": 7,
      "40": 7,
      "41": 7,
      "42": 7,
      "43": 7,
      "44": 3,
      "45": 3
    }
  },
  {
    "id": 18,
    "nome": "Tênis Street Branco",
    "categoria": "tenis",
    "preco": 399.9,
    "precoAntigo": 499.9,
    "avaliacao": 4.8,
    "avaliacoes": 438,
    "tamanhos": [
      "34",
      "35",
      "36",
      "37",
      "38",
      "39",
      "40",
      "41",
      "42",
      "43",
      "44",
      "45"
    ],
    "imagem": "https://images.unsplash.com/photo-1600185365483-26d7a4cc7519?auto=format&fit=crop&w=900&q=80",
    "descricao": "Clássico branco de cano baixo, combina com cargo, baggy e jogger. Solado de borracha com grip.",
    "estoque": {
      "34": 3,
      "35": 3,
      "36": 7,
      "37": 7,
      "38": 7,
      "39": 7,
      "40": 7,
      "41": 7,
      "42": 7,
      "43": 7,
      "44": 3,
      "45": 3
    }
  },
  {
    "id": 19,
    "nome": "Tênis Chunky Azul-Gelo",
    "categoria": "tenis",
    "preco": 499.9,
    "precoAntigo": null,
    "avaliacao": 4.7,
    "avaliacoes": 221,
    "novo": true,
    "tamanhos": [
      "34",
      "35",
      "36",
      "37",
      "38",
      "39",
      "40",
      "41",
      "42",
      "43",
      "44",
      "45"
    ],
    "imagem": "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=900&q=80",
    "descricao": "Solado chunky e detalhes azul-gelo no clima da Coleção Ártica. Conforto pra andar o dia todo.",
    "estoque": {
      "34": 3,
      "35": 3,
      "36": 7,
      "37": 7,
      "38": 7,
      "39": 7,
      "40": 7,
      "41": 7,
      "42": 7,
      "43": 7,
      "44": 3,
      "45": 3
    }
  },
  {
    "id": 20,
    "nome": "Tênis Skate Preto",
    "categoria": "tenis",
    "preco": 349.9,
    "precoAntigo": 449.9,
    "avaliacao": 4.8,
    "avaliacoes": 356,
    "tamanhos": [
      "34",
      "35",
      "36",
      "37",
      "38",
      "39",
      "40",
      "41",
      "42",
      "43",
      "44",
      "45"
    ],
    "imagem": "https://images.unsplash.com/photo-1608231387042-66d1773070a5?auto=format&fit=crop&w=900&q=80",
    "descricao": "Cano médio reforçado, palmilha macia e visual skate old school pra usar com qualquer calça.",
    "estoque": {
      "34": 3,
      "35": 3,
      "36": 7,
      "37": 7,
      "38": 7,
      "39": 7,
      "40": 7,
      "41": 7,
      "42": 7,
      "43": 7,
      "44": 3,
      "45": 3
    }
  },
  {
    "id": 13,
    "nome": "Gorro Beanie Canelado",
    "categoria": "acessorios",
    "preco": 69.9,
    "precoAntigo": 99.9,
    "avaliacao": 4.8,
    "avaliacoes": 521,
    "tamanhos": [
      "Único"
    ],
    "imagem": "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?auto=format&fit=crop&w=900&q=80",
    "descricao": "Tricô canelado com dobra e etiqueta bordada. O clássico do inverno street.",
    "estoque": {
      "Único": 15
    }
  },
  {
    "id": 14,
    "nome": "Mochila Urban Impermeável",
    "categoria": "acessorios",
    "preco": 269.9,
    "precoAntigo": 349.9,
    "avaliacao": 4.9,
    "avaliacoes": 267,
    "novo": true,
    "tamanhos": [
      "Único"
    ],
    "imagem": "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=80",
    "descricao": "Compartimento pra notebook de 15 polegadas, tecido impermeável e bolso antifurto nas costas.",
    "estoque": {
      "Único": 15
    }
  },
  {
    "id": 15,
    "nome": "Óculos Ski Retrô",
    "categoria": "acessorios",
    "preco": 149.9,
    "precoAntigo": 199.9,
    "avaliacao": 4.6,
    "avaliacoes": 132,
    "tamanhos": [
      "Único"
    ],
    "imagem": "https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=900&q=80",
    "descricao": "Armação larga estilo ski com lente UV400 espelhada. Acompanha case rígido e flanela.",
    "estoque": {
      "Único": 15
    }
  },
  {
    "id": 16,
    "nome": "Boné Aba Reta Preto",
    "categoria": "acessorios",
    "preco": 89.9,
    "precoAntigo": 119.9,
    "avaliacao": 4.8,
    "avaliacoes": 431,
    "tamanhos": [
      "Único"
    ],
    "imagem": "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?auto=format&fit=crop&w=900&q=80",
    "descricao": "Aba reta, bordado frontal e ajuste snapback. Pra usar com ou sem capuz.",
    "estoque": {
      "Único": 15
    }
  }
];
