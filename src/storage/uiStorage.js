const SIDEBAR_KEY = 'pehnawa_sidebar_collapsed';

export function getSidebarCollapsed() {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    return saved !== null ? saved === 'true' : true;
  } catch (err) {
    return true;
  }
}

export function setSidebarCollapsed(isCollapsed) {
  try {
    localStorage.setItem(SIDEBAR_KEY, isCollapsed ? 'true' : 'false');
  } catch (err) {
    console.error('Failed to save sidebar collapsed state:', err);
  }
}
