/**
 * Profile page hooks.
 *
 * Hooks genericos de identidade e CRUD pertencem a `core/profiles`.
 * Este barrel fica restrito aos hooks de experiencia do modulo.
 */

export { useActivityStats } from './useActivityStats';
export { useEcosystemSummary } from './useEcosystemSummary';
export { useContaWorkspace } from '@/core/profiles/hooks/useContaWorkspace';
export { useProfileCompleteness } from './useProfileCompleteness';
export { useSavedPosts } from './useSavedPosts';
export { useUserActivity } from './useUserActivity';
export { useUserPosts } from './useUserPosts';
