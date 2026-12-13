export const windows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
export const shortcut = windows ? 'Ctrl+' : '⌘';

// Native paths may include a drive, a UNC server or an extended-length prefix.
// A backslash is a valid part of a file name on macOS.
export function pathParts(path: string) {
  return path.split(/^(?:[a-z]:[\\/]|\\\\)/i.test(path) ? /[\\/]/ : '/').filter(Boolean);
}

export function fileName(path: string) {
  return pathParts(path).at(-1) || path;
}

export function childPath(root: string, relative: string) {
  const win = /^(?:[a-z]:[\\/]|\\\\)/i.test(root);
  return win ? root.replace(/[\\/]$/, '') + '\\' + relative.replaceAll('/', '\\') : root.replace(/\/$/, '') + '/' + relative;
}
