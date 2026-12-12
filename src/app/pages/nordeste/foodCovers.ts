import foodAcai from "@/assets/gastronomy/cat-acai.jpg";
import foodBars from "@/assets/gastronomy/cat-bares.jpg";
import foodCafes from "@/assets/gastronomy/cat-cafes.jpg";
import foodBurgers from "@/assets/gastronomy/cat-hamburgueria.jpg";
import foodSnacks from "@/assets/gastronomy/cat-lanchonetes.jpg";
import foodMeals from "@/assets/gastronomy/cat-marmitas.jpg";
import foodPizza from "@/assets/gastronomy/cat-pizzarias.jpg";
import foodRestaurants from "@/assets/gastronomy/cat-restaurantes.jpg";
import foodSushi from "@/assets/gastronomy/cat-sushi.jpg";
import type { FoodPlace } from "./foodCatalog";

/**
 * Capa ilustrativa por categoria (provisória, até cada lugar ter a sua foto).
 * Fonte única: o cartão do portal e o topo da página do estabelecimento usam a mesma imagem.
 */
const COVERS: Record<string, string> = {
  Pizzaria: foodPizza,
  "Restaurante e marmita": foodMeals,
  "Lanchonete e hambúrguer": foodSnacks,
  "Café e padaria": foodCafes,
  "Açaí e sorveteria": foodAcai,
  "Bar e petiscos": foodBars,
  "Espetinho e churrasco": foodRestaurants,
  "Acarajé e baiana": foodRestaurants,
  "Doceria e confeitaria": foodCafes,
  "Comida japonesa": foodSushi,
  Outros: foodBurgers,
};

export function foodCover(category: FoodPlace["category"]): string {
  return COVERS[category] ?? foodRestaurants;
}
