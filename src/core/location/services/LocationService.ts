/**
 * Location Service - Implementation
 *
 * Fail-closed: identidade territorial só é afirmada quando provada
 * (id/path/slug+pai conferem com o pedido), entrada malformada é erro
 * explícito (nunca default inventado) e payload de lista malformado é
 * erro, nunca vazio/`has_more` falso.
 */

import type { ILocationService } from './ILocationService';
import type { ILocationRepository } from '../repositories/ILocationRepository';
import type {
  GetLocationByIdInput,
  GetLocationByPathInput,
  GetLocationBySlugWithinParentInput,
  GetAncestorsInput,
  GetDescendantsInput,
  GetChildrenInput,
  ValidateLocationInput,
  GetLocationOutput,
  GetAncestorsOutput,
  GetDescendantsOutput,
  GetChildrenOutput,
  ValidateLocationOutput,
  GetLocationTreeOutput,
  Location,
  LocationTree,
} from '../types';
import {
  LocationErrorCode,
  LocationStatus,
  LocationType,
  LOCATION_PAGINATION,
} from '../types';
import { LocationError } from '../errors/LocationError';
import { isValidSlug } from "@/shared/validation/validators/common.validators";

// Path territorial provado: /segmento[/segmento...], cada segmento um
// slug canônico (SSOT isValidSlug) — sem regex de quantificador aninhado.
function isValidTerritoryPath(path: unknown): path is string {
  if (typeof path !== 'string' || !path.startsWith('/') || path === '/') {
    return false;
  }
  return path
    .slice(1)
    .split('/')
    .every((segment) => isValidSlug(segment));
}
const LOCATION_TYPES = new Set<string>(Object.values(LocationType));
const LOCATION_STATUSES = new Set<string>(Object.values(LocationStatus));

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Território só provado com identidade completa e enums conhecidos. */
function isProvenLocation(value: unknown): value is Location {
  if (!value || typeof value !== 'object') return false;
  const loc = value as Partial<Location>;
  return (
    isNonBlankString(loc.id) &&
    loc.id === loc.id.trim() &&
    (loc.parent_id === null ||
      (isNonBlankString(loc.parent_id) && loc.parent_id === loc.parent_id.trim())) &&
    typeof loc.type === 'string' &&
    LOCATION_TYPES.has(loc.type) &&
    typeof loc.slug === 'string' &&
    isValidSlug(loc.slug) &&
    isNonBlankString(loc.name) &&
    typeof loc.geographic_path === 'string' &&
    isValidTerritoryPath(loc.geographic_path) &&
    typeof loc.status === 'string' &&
    LOCATION_STATUSES.has(loc.status)
  );
}

export class LocationService implements ILocationService {
  constructor(private repository: ILocationRepository) {}

  async getLocationById(input: GetLocationByIdInput): Promise<GetLocationOutput> {
    const id = this.requireId(input?.id);
    const location = await this.repository.findById(id);
    if (!location) {
      throw this.createError(LocationErrorCode.LOCATION_NOT_FOUND, `Location ${id} not found`);
    }
    return { location: this.assertIdentity(location, { id }) };
  }

  async getLocationByPath(input: GetLocationByPathInput): Promise<GetLocationOutput> {
    const path = input?.path;
    if (!isValidTerritoryPath(path)) {
      throw this.createError(LocationErrorCode.INVALID_PATH, 'Path must be a canonical geographic path');
    }
    const location = await this.repository.findByPath(path);
    if (!location) {
      throw this.createError(LocationErrorCode.LOCATION_NOT_FOUND, `Location with path ${path} not found`);
    }
    return { location: this.assertIdentity(location, { geographic_path: path }) };
  }

  async getLocationBySlugWithinParent(input: GetLocationBySlugWithinParentInput): Promise<GetLocationOutput> {
    const slug = input?.slug;
    if (!isValidSlug(slug)) {
      throw this.createError(LocationErrorCode.INVALID_SLUG, 'Slug is required and must be canonical');
    }
    const parentId = this.requireId(input?.parent_id, LocationErrorCode.PARENT_NOT_FOUND);

    const parent = await this.repository.findById(parentId);
    if (!parent) {
      throw this.createError(LocationErrorCode.PARENT_NOT_FOUND, `Parent ${parentId} not found`);
    }
    this.assertIdentity(parent, { id: parentId });

    const location = await this.repository.findBySlugWithinParent(slug, parentId);
    if (!location) {
      throw this.createError(
        LocationErrorCode.LOCATION_NOT_FOUND,
        `Location with slug ${slug} not found within parent ${parentId}`
      );
    }
    return { location: this.assertIdentity(location, { slug, parent_id: parentId }) };
  }

  async getAncestors(input: GetAncestorsInput): Promise<GetAncestorsOutput> {
    const locationId = this.requireId(input?.location_id);
    const includeSelf = this.requireOptionalBoolean(input?.include_self);
    await this.requireExisting(locationId);

    const ancestors = await this.repository.findAncestors(locationId, includeSelf);
    const proven = this.assertLocationList(ancestors, 'ancestors');
    const selfCount = proven.filter((loc) => loc.id === locationId).length;
    if (includeSelf === true && selfCount !== 1) {
      throw this.inconsistent('ancestors must include the location itself exactly once');
    }
    if (includeSelf !== true && selfCount !== 0) {
      throw this.inconsistent('ancestors must not include the location itself');
    }
    return { ancestors: proven, count: proven.length };
  }

  async getDescendants(input: GetDescendantsInput): Promise<GetDescendantsOutput> {
    const locationId = this.requireId(input?.location_id);
    const includeSelf = this.requireOptionalBoolean(input?.include_self);
    const maxDepth = this.requirePositiveInteger(
      input?.max_depth,
      LOCATION_PAGINATION.MAX_DEPTH,
      'max_depth'
    );
    if (maxDepth > LOCATION_PAGINATION.MAX_DEPTH) {
      throw this.createError(
        LocationErrorCode.INVALID_HIERARCHY,
        `Max depth cannot exceed ${LOCATION_PAGINATION.MAX_DEPTH}`
      );
    }
    const { page, pageSize } = this.requirePagination(input);
    await this.requireExisting(locationId);

    const result = await this.repository.findDescendants(locationId, {
      include_self: includeSelf,
      max_depth: maxDepth,
      page,
      page_size: pageSize,
    });
    const { locations, totalCount } = this.assertPagedResult(result, page, pageSize);
    for (const loc of locations) {
      const isSelf = loc.id === locationId;
      if (isSelf && includeSelf !== true) {
        throw this.inconsistent('descendants must not include the location itself');
      }
      if (!isSelf && loc.parent_id === null) {
        throw this.inconsistent('descendant without parent');
      }
    }
    return {
      descendants: locations,
      total_count: totalCount,
      page,
      page_size: pageSize,
      has_more: page * pageSize < totalCount,
    };
  }

  async getChildren(input: GetChildrenInput): Promise<GetChildrenOutput> {
    const locationId = this.requireId(input?.location_id);
    if (input?.type !== undefined && !LOCATION_TYPES.has(input.type)) {
      throw this.createError(LocationErrorCode.INVALID_TYPE, 'Invalid location type filter');
    }
    if (input?.status !== undefined && !LOCATION_STATUSES.has(input.status)) {
      throw this.createError(LocationErrorCode.INVALID_TYPE, 'Invalid location status filter');
    }
    const { page, pageSize } = this.requirePagination(input);
    await this.requireExisting(locationId);

    const result = await this.repository.findChildren(locationId, {
      type: input.type,
      status: input.status,
      page,
      page_size: pageSize,
    });
    const { locations, totalCount } = this.assertPagedResult(result, page, pageSize);
    for (const loc of locations) {
      if (loc.parent_id !== locationId) {
        throw this.inconsistent('child does not belong to the requested parent');
      }
      if (input.type !== undefined && loc.type !== input.type) {
        throw this.inconsistent('child does not match the requested type');
      }
      if (input.status !== undefined && loc.status !== input.status) {
        throw this.inconsistent('child does not match the requested status');
      }
    }
    return {
      children: locations,
      total_count: totalCount,
      page,
      page_size: pageSize,
      has_more: page * pageSize < totalCount,
    };
  }

  async validateLocation(input: ValidateLocationInput): Promise<ValidateLocationOutput> {
    const errors: string[] = [];
    let locationId: string;
    try {
      locationId = this.requireId(input?.location_id);
    } catch {
      return { is_valid: false, location: null, validation_errors: ['Invalid location ID'] };
    }
    if (input.required_status !== undefined && !LOCATION_STATUSES.has(input.required_status)) {
      errors.push(`Unknown required status ${String(input.required_status)}`);
    }
    if (input.required_type !== undefined && !LOCATION_TYPES.has(input.required_type)) {
      errors.push(`Unknown required type ${String(input.required_type)}`);
    }

    const location = await this.repository.findById(locationId);
    if (!location) {
      return {
        is_valid: false,
        location: null,
        validation_errors: [...errors, 'Location not found'],
      };
    }
    if (!isProvenLocation(location) || location.id !== locationId) {
      return {
        is_valid: false,
        location: null,
        validation_errors: [...errors, 'Location identity is inconsistent'],
      };
    }

    if (
      input.required_status !== undefined &&
      LOCATION_STATUSES.has(input.required_status) &&
      location.status !== input.required_status
    ) {
      errors.push(`Location status is ${location.status}, expected ${input.required_status}`);
    }
    if (
      input.required_type !== undefined &&
      LOCATION_TYPES.has(input.required_type) &&
      location.type !== input.required_type
    ) {
      errors.push(`Location type is ${location.type}, expected ${input.required_type}`);
    }

    return { is_valid: errors.length === 0, location, validation_errors: errors };
  }

  async getLocationTree(input: GetLocationByIdInput): Promise<GetLocationTreeOutput> {
    const id = this.requireId(input?.id);
    const location = await this.repository.findById(id);
    if (!location) {
      throw this.createError(LocationErrorCode.LOCATION_NOT_FOUND, `Location ${id} not found`);
    }
    const root = this.assertIdentity(location, { id });
    const tree = await this.buildTree(root, 0, new Set([root.id]));
    return { tree, total_nodes: this.countNodes(tree) };
  }

  private async buildTree(
    location: Location,
    depth: number,
    seen: Set<string>
  ): Promise<LocationTree> {
    if (depth > LOCATION_PAGINATION.MAX_DEPTH) {
      throw this.createError(LocationErrorCode.INVALID_HIERARCHY, 'Location tree exceeds max depth');
    }
    const childrenResult = await this.repository.findChildren(location.id, {
      page: 1,
      page_size: 1000,
    });
    const { locations, totalCount } = this.assertPagedResult(childrenResult, 1, 1000);
    if (totalCount > locations.length) {
      // Árvore parcial nunca é apresentada como completa.
      throw this.inconsistent('location tree is truncated');
    }

    const children: LocationTree[] = [];
    for (const child of locations) {
      if (child.parent_id !== location.id) {
        throw this.inconsistent('child does not belong to the requested parent');
      }
      if (seen.has(child.id)) {
        throw this.createError(
          LocationErrorCode.CIRCULAR_REFERENCE,
          `Circular reference at location ${child.id}`
        );
      }
      seen.add(child.id);
      children.push(await this.buildTree(child, depth + 1, seen));
    }
    return { location, children, depth };
  }

  private countNodes(tree: LocationTree): number {
    let count = 1;
    for (const child of tree.children) {
      count += this.countNodes(child);
    }
    return count;
  }

  private requireId(
    value: unknown,
    code: LocationErrorCode = LocationErrorCode.INVALID_LOCATION_ID
  ): string {
    if (!isNonBlankString(value)) {
      throw this.createError(code, 'Invalid location ID');
    }
    return value.trim();
  }

  private requireOptionalBoolean(value: unknown): boolean | undefined {
    if (value === undefined) return undefined;
    if (typeof value !== 'boolean') {
      throw this.createError(LocationErrorCode.INVALID_HIERARCHY, 'include_self must be a boolean');
    }
    return value;
  }

  private requirePositiveInteger(
    value: unknown,
    defaultValue: number,
    field: string
  ): number {
    if (value === undefined) return defaultValue;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
      throw this.createError(
        LocationErrorCode.INVALID_HIERARCHY,
        `${field} must be a positive integer`
      );
    }
    return value;
  }

  private requirePagination(input: { page?: number; page_size?: number }): {
    page: number;
    pageSize: number;
  } {
    const page = this.requirePositiveInteger(input?.page, LOCATION_PAGINATION.DEFAULT_PAGE, 'page');
    const requestedSize = this.requirePositiveInteger(
      input?.page_size,
      LOCATION_PAGINATION.DEFAULT_PAGE_SIZE,
      'page_size'
    );
    return { page, pageSize: Math.min(requestedSize, LOCATION_PAGINATION.MAX_PAGE_SIZE) };
  }

  private async requireExisting(locationId: string): Promise<Location> {
    const location = await this.repository.findById(locationId);
    if (!location) {
      throw this.createError(LocationErrorCode.LOCATION_NOT_FOUND, `Location ${locationId} not found`);
    }
    return this.assertIdentity(location, { id: locationId });
  }

  private assertIdentity(
    location: Location,
    expected: Partial<Pick<Location, 'id' | 'slug' | 'parent_id' | 'geographic_path'>>
  ): Location {
    if (!isProvenLocation(location)) {
      throw this.inconsistent('location identity is incomplete or malformed');
    }
    for (const [key, value] of Object.entries(expected)) {
      if (location[key as keyof typeof expected] !== value) {
        throw this.inconsistent(`location ${key} does not match the request`);
      }
    }
    return location;
  }

  private assertLocationList(value: unknown, field: string): Location[] {
    if (!Array.isArray(value)) {
      throw this.inconsistent(`${field} payload is not a list`);
    }
    const seen = new Set<string>();
    for (const item of value) {
      if (!isProvenLocation(item)) {
        throw this.inconsistent(`${field} contains a malformed location`);
      }
      if (seen.has(item.id)) {
        throw this.inconsistent(`${field} contains a duplicated location`);
      }
      seen.add(item.id);
    }
    return value as Location[];
  }

  private assertPagedResult(
    result: unknown,
    page: number,
    pageSize: number
  ): { locations: Location[]; totalCount: number } {
    if (!result || typeof result !== 'object') {
      throw this.inconsistent('paged payload is malformed');
    }
    const { locations, total_count: totalCount } = result as {
      locations?: unknown;
      total_count?: unknown;
    };
    const proven = this.assertLocationList(locations, 'locations');
    if (
      typeof totalCount !== 'number' ||
      !Number.isInteger(totalCount) ||
      totalCount < 0 ||
      totalCount < proven.length ||
      proven.length > pageSize ||
      (page - 1) * pageSize + proven.length > totalCount
    ) {
      throw this.inconsistent('paged total_count is inconsistent with the page');
    }
    return { locations: proven, totalCount };
  }

  private inconsistent(message: string): LocationError {
    return this.createError(LocationErrorCode.DATABASE_ERROR, `Inconsistent location data: ${message}`);
  }

  private createError(code: LocationErrorCode, message: string, details?: Record<string, unknown>): LocationError {
    return new LocationError(code, message, details);
  }
}
