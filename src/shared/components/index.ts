/**
 * Shared Components
 *
 * Componentes compartilhados entre módulos
 */

// UI nao entra neste barrel: reexportar ./ui puxaria todos os
// primitivos (incl. pesados) para quem importasse daqui.
// Import direto por arquivo: "@/shared/components/ui/<arquivo>".

// Badges
export * from "./badges";
