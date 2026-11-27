/** Tạo slug ASCII từ chuỗi tiếng Việt: bỏ dấu, `đ` -> `d`, ký tự lạ thành dấu gạch ngang. */
export function slugify(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}
