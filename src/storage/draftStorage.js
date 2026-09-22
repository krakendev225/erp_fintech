export function saveDraft(key, data) {
  if (!key || !key.endsWith('_draft')) {
    console.warn(`Draft key "${key}" must end with "_draft". Save skipped.`);
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.error(`Failed to save draft for key "${key}":`, err);
  }
}

export function loadDraft(key) {
  if (!key || !key.endsWith('_draft')) {
    return null;
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error(`Failed to load draft for key "${key}":`, err);
    return null;
  }
}

export function clearDraft(key) {
  if (!key || !key.endsWith('_draft')) {
    return;
  }
  try {
    localStorage.removeItem(key);
  } catch (err) {
    console.error(`Failed to clear draft for key "${key}":`, err);
  }
}
