export interface DiffOptions {
  ignoreSpace?: boolean;
  ignoreCase?: boolean;
}
export function comparable(text: string, options: DiffOptions = {}) {
  const value = options.ignoreSpace ? text.replace(/\s+/gu, '') : text;
  return options.ignoreCase ? value.toLowerCase() : value;
}
