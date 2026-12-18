// Semente do backend: as categorias da loja, SEM produtos.
// O Gustavo pediu pra apagar todos os produtos de exemplo
// (18 dez 2026): a loja nasce vazia e as roupas entram pelo ADM.
// Na primeira execução isto é gravado em data/db.json; depois
// quem manda é o db.json (ADM) — restart/redeploy não ressuscita
// produto nenhum.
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

// Nenhum produto de exemplo: cadastre as roupas pelo ADM.
export const PRODUTOS_SEED = [];
