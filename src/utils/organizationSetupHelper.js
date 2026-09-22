import { purgeLegacyBusinessKeys } from '../storage/storagePolicy.js';

export const ALL_STORAGE_KEYS = [];

/**
 * Clears persistent client state and legacy LocalStorage keys safely without affecting PostgreSQL server data.
 */
export function clearAllOrganizationData() {
  purgeLegacyBusinessKeys();
  return true;
}

/**
 * Client-side LocalStorage backup export is deprecated.
 * All ERP business data is authoritatively stored in PostgreSQL.
 */
export function exportAllData() {
  throw new Error('Client-side LocalStorage export is deprecated. PostgreSQL is the sole authoritative database for all ERP records.');
}

/**
 * Client-side LocalStorage backup import is deprecated.
 * All ERP business data is authoritatively managed via PostgreSQL API.
 */
export function importAllData() {
  throw new Error('Client-side LocalStorage backup import is deprecated. All ERP business data is managed directly in PostgreSQL.');
}
