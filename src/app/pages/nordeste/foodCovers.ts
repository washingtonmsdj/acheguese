import foodAcai from "@/assets/gastronomy/cat-acai.jpg";
import foodBars from "@/assets/gastronomy/cat-bares.jpg";
import foodCafes from "@/assets/gastronomy/cat-cafes.jpg";
import foodBurgers from "@/assets/gastronomy/cat-hamburgueria.jpg";
import foodSnacks from "@/assets/gastronomy/cat-lanchonetes.jpg";
import foodMeals from "@/assets/gastronomy/cat-marmitas.jpg";
import foodPizza from "@/assets/gastronomy/cat-pizzarias.jpg";
import foodRestaurants from "@/assets/gastronomy/cat-restaurantes.jpg";
import foodSushi from "@/assets/gastronomy/cat-sushi.jpg";
import { foodKind, type FoodKindCuisine, type FoodPlace } from "./foodCatalog";

/**
 * Capa ilustrativa por categoria (provisória, até cada lugar ter a sua foto).
 * Fonte única: o cartão do portal e o topo da página do estabelecimento usam a mesma imagem.
 *
 * A chave é a `cuisine` do `foodKind` (SSOT da categoria), não a string crua
 * da base: acento/caixa diferentes ("lanchonete e hamburguer") já caíam na
 * capa genérica de restaurantes enquanto ícone/nome diziam "Lanches", e
 * categoria desconhecida divergia do `foodKind` (Outros). O `Record`
 * exaustivo faz o `tsc` recusar tipo novo sem capa, em vez de fallback mudo.
 */
const COVERS: Record<FoodKindCuisine, string> = {
  pizzaria: foodPizza,
  regional: foodMeals,
  lanchonete: foodSnacks,
  cafeteria: foodCafes,
  sorveteria: foodAcai,
  bar: foodBars,
  churrascaria: foodRestaurants,
  baiana: foodRestaurants,
  doceria: foodCafes,
  japonesa: foodSushi,
  outros: foodBurgers,
};

export function foodCover(category: FoodPlace["category"]): string {
  return COVERS[foodKind(category).cuisine];
}
