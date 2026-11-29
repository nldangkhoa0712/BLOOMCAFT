/** Escape `%`, `_` và `\` để chuỗi người dùng nhập được so khớp nguyên văn trong `LIKE`/`ILIKE`. */
export function escapeLikePattern(value: string): string {
    return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** Mẫu "chứa" an toàn cho `ILIKE`. */
export function containsPattern(value: string): string {
    return `%${escapeLikePattern(value)}%`;
}
