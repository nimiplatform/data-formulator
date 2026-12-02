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
