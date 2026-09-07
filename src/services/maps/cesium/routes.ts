/**
 * Cesium Routes Service
 * Thin wrappers kept for backwards compatibility.
 * Core logic lives in entities.ts.
 */

export { upsertRoute as drawRoute, removeRouteEntity as removeRoute, removeRouteEntity as clearAllRoutes } from './entities';
export type { RouteEntityOptions as DrawRouteOptions } from './entities';
