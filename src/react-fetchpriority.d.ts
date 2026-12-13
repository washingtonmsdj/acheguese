import "react";

// React 18.3 nao reconhece a prop camelCase `fetchPriority` em elemento DOM
// (aviso no console: "does not recognize the prop ... spell it as lowercase")
// e os tipos so declaram a forma camelCase. A forma minuscula e o atributo
// HTML real: o React 18 a repassa ao DOM sem aviso e o navegador aplica a
// prioridade. Esta declaracao ensina o tipo da forma minuscula ate o React 19,
// quando a prop camelCase passa a ser suportada e isto pode ser removido.
declare module "react" {
  interface ImgHTMLAttributes<T> {
    fetchpriority?: "high" | "low" | "auto";
  }
}
