// Thin wrapper over window.granite (see src/preload/index.js).
// Each call returns the data or throws an Error with .field for form errors.
export async function call(fn, ...args) {
  if (!window.granite) throw new Error('The app bridge is not available. Start Granite with npm start.');
  const result = await fn(window.granite)(...args);
  if (!result?.ok) {
    const err = new Error(result?.error ?? 'Something went wrong.');
    err.field = result?.field;
    throw err;
  }
  return result.data;
}

export const api = {
  appInfo: () => call((g) => g.app.info),
  authState: () => call((g) => g.auth.state),
  setup: (input) => call((g) => g.auth.setup, input),
  signIn: (login, password) => call((g) => g.auth.signIn, login, password),
  signOut: () => call((g) => g.auth.signOut),
  dbInfo: () => call((g) => g.db.info),
  sidebar: () => call((g) => g.workspace.sidebar),
  createSpace: (input) => call((g) => g.spaces.create, input)
};
