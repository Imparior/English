import { createRepos } from './repos';
import { defaultBackend } from './idb';

export * from './db';
export * from './types';
export * from './backend';
export * from './memory';
export * from './repos';
export * from './backup';
export { idbBackend, openIdb, defaultBackend, DB_NAME } from './idb';
/** The app's repos over IndexedDB. */
export const repos = createRepos(defaultBackend);
