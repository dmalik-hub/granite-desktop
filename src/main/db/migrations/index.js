// Ordered list of migrations. To change the schema, add a new file
// (e.g. 003_add_time_tracking.js) and append it here. Never edit a
// migration that has already shipped.
import m001 from './001_initial_schema.js';
import m002 from './002_seed_roles.js';

export const migrations = [m001, m002];
