// Ordered list of migrations. To change the schema, add a new file
// (e.g. 003_add_time_tracking.js) and append it here. Never edit a
// migration that has already shipped.
import m001 from './001_initial_schema.js';
import m002 from './002_seed_roles.js';
import m003 from './003_folders.js';
import m004 from './004_step3_features.js';
import m005 from './005_dashboard_widgets.js';
import m006 from './006_mentions_resolved.js';
import m007 from './007_sessions.js';
import m008 from './008_appearance.js';
import m009 from './009_client_contacts.js';
import m010 from './010_invoices.js';
import m011 from './011_time_tracking.js';

export const migrations = [m001, m002, m003, m004, m005, m006, m007, m008, m009, m010, m011];
