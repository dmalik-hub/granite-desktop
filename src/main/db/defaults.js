// Defaults used by app code (step 3) when creating new records.

/** Statuses created for every new space; users can rename or add more. */
export const DEFAULT_STATUSES = [
  { name: 'To do', color: '#8d8d8d', category: 'todo' },
  { name: 'In progress', color: '#0f62fe', category: 'in_progress' },
  { name: 'In review', color: '#8a3ffc', category: 'in_progress' },
  { name: 'Done', color: '#24a148', category: 'done' }
];

/** Task priority values stored in tasks.priority (NULL = no priority). */
export const PRIORITIES = [
  { value: 1, label: 'Urgent', color: '#da1e28' },
  { value: 2, label: 'High', color: '#ff832b' },
  { value: 3, label: 'Normal', color: '#0f62fe' },
  { value: 4, label: 'Low', color: '#8d8d8d' }
];
