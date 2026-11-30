export const TOKEN_KEY = 'token';

function reportStorageFailure(operation) {
  if (typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn(`[Storage] localStorage ${operation} failed.`);
  }
}

export function getStorageItem(key) {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }

    return localStorage.getItem(key);
  } catch {
    reportStorageFailure('read');
    return null;
  }
}

export function setStorageItem(key, value) {
  try {
    if (typeof localStorage === 'undefined') {
      return false;
    }

    localStorage.setItem(key, value);
    return true;
  } catch {
    reportStorageFailure('write');
    return false;
  }
}

export function getToken() {
  return getStorageItem(TOKEN_KEY);
}

export function setToken(token) {
  if (typeof token !== 'string' || !token.trim()) {
    return false;
  }

  return setStorageItem(TOKEN_KEY, token);
}

export function removeToken() {
  try {
    if (typeof localStorage === 'undefined') {
      return false;
    }

    localStorage.removeItem(TOKEN_KEY);
    return true;
  } catch {
    reportStorageFailure('remove');
    return false;
  }
}
