export function unzip(bytes: Uint8Array): Map<string, () => string>;
export function readSheet(bytes: Uint8Array, number?: number): Record<string, string | number>[];
