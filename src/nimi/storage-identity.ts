let active: string | undefined;

export function bindStorageIdentity(id: string) {
  if (active && active !== id) return false;
  active = id;
  return true;
}

export function workspaceStorageKey() {
  if (!active) throw new Error('Workspace storage is unavailable');
  return active;
}

// The upstream Redux store and its persistence bridge are document singletons.
// A finished Web logout releases both without deleting the saved workspace.
export function discardSignedOutWorkspace() {
  if (active) {
    active = undefined;
    location.reload();
  }
}
