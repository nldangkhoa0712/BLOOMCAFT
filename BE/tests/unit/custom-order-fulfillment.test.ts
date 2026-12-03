import { describe, expect, it } from 'vitest';
import { findReservationShortfalls } from '../../src/modules/admin-orders/admin-orders.rules';
import { toRecipeView } from '../../src/modules/fulfillment/fulfillment.rules';
import { buildRecipeSnapshot } from '../../src/modules/orders/orders.design.rules';
import { readDesignInfo } from '../../src/modules/orders/orders.service';

describe('findReservationShortfalls', () => {
    it('đủ giữ chỗ thì không có mục thiếu', () => {
        expect(
            findReservationShortfalls(
                [{ key: 'i:a', thousandths: 10_000 }, { key: 'p:x', thousandths: 2_000 }],
                [{ key: 'i:a', thousandths: 10_000 }, { key: 'p:x', thousandths: 2_000 }],
            ),
        ).toEqual([]);
    });

    it('thiếu hẳn một mục hoặc giữ chỗ ít hơn nhu cầu thì báo mục đó', () => {
        const shortfalls = findReservationShortfalls(
            [{ key: 'i:a', thousandths: 10_000 }, { key: 'i:b', thousandths: 2_500 }],
            [{ key: 'i:a', thousandths: 9_999 }],
        );
        expect(shortfalls).toEqual([
            { key: 'i:a', required: 10_000, active: 9_999 },
            { key: 'i:b', required: 2_500, active: 0 },
        ]);
    });

    it('cộng dồn nhiều dòng cùng khoá và chấp nhận giữ chỗ dư', () => {
        expect(
            findReservationShortfalls(
                [{ key: 'p:x', thousandths: 1_000 }, { key: 'p:x', thousandths: 1_000 }],
                [{ key: 'p:x', thousandths: 1_000 }, { key: 'p:x', thousandths: 1_500 }],
            ),
        ).toEqual([]);
    });

    it('đơn không cần giữ chỗ gì thì luôn đủ', () => {
        expect(findReservationShortfalls([], [])).toEqual([]);
    });
});

describe('toRecipeView', () => {
    const snapshot = {
        name: 'Bó hồng pastel',
        explanation: 'Cắm tầng thấp, giấy kraft ngoài cùng.',
        items: [
            { ingredientId: 'i1', code: 'HONG', name: 'Hồng pastel', unit: 'cành', quantity: '10.000' },
            { ingredientId: 'i2', name: 'Giấy kraft', unit: 'tờ', quantity: '2.500' },
        ],
    };

    it('đọc tên, nguyên liệu, định lượng và hướng dẫn từ bản chụp', () => {
        expect(toRecipeView(snapshot)).toEqual({
            name: 'Bó hồng pastel',
            instructions: 'Cắm tầng thấp, giấy kraft ngoài cùng.',
            ingredients: [
                { ingredientId: 'i1', code: 'HONG', name: 'Hồng pastel', unit: 'cành', quantity: '10.000' },
                { ingredientId: 'i2', code: null, name: 'Giấy kraft', unit: 'tờ', quantity: '2.500' },
            ],
        });
    });

    it('đơn cũ chưa chụp lời giải thích thì hướng dẫn là null', () => {
        const { explanation: _explanation, ...legacy } = snapshot;
        expect(toRecipeView(legacy)?.instructions).toBeNull();
    });

    it('sản phẩm thường (chỉ sku/slug) hoặc dữ liệu hỏng thì không có công thức', () => {
        expect(toRecipeView({ sku: 'x', slug: 'y' })).toBeNull();
        expect(toRecipeView(null)).toBeNull();
        expect(toRecipeView('abc')).toBeNull();
        expect(toRecipeView({ items: [{ name: 1 }, null, 'x'] })).toBeNull();
    });
});

describe('bản chụp công thức của đơn custom', () => {
    const lines = [
        { ingredientId: 'i1', code: 'HONG', name: 'Hồng', unit: 'cành', active: true, quantity: '10.000', unitCostSnapshot: '10000.00', onHandQty: '100', reservedQty: '0' },
    ];
    const base = {
        designId: 'd1',
        versionId: 'v1',
        recipeId: 'r1',
        recipeCode: 'AI-1',
        recipeName: 'Bó thử',
        materialCost: '100000.00',
        laborCost: '50000.00',
        sellingPrice: '212000.00',
        lines,
    };

    it('lưu lời giải thích của AI để làm hướng dẫn cho florist', () => {
        const snapshot = buildRecipeSnapshot({ ...base, explanation: 'Phối tông nhẹ nhàng' });
        expect(snapshot.explanation).toBe('Phối tông nhẹ nhàng');
        expect(toRecipeView(snapshot)?.instructions).toBe('Phối tông nhẹ nhàng');
    });

    it('không có lời giải thích thì lưu null', () => {
        expect(buildRecipeSnapshot(base).explanation).toBeNull();
    });
});

describe('readDesignInfo', () => {
    it('lấy giá và lời giải thích từ bản chụp, không tính lại', () => {
        expect(
            readDesignInfo(
                { explanation: 'Từ bản chụp', materialCost: '1.00', laborCost: '2.00', sellingPrice: '3.00' },
                'Lời giải thích hiện tại đã bị đổi',
            ),
        ).toEqual({ explanation: 'Từ bản chụp', materialCost: '1.00', laborCost: '2.00', sellingPrice: '3.00' });
    });

    it('đơn cũ không có lời giải thích trong bản chụp thì dùng lời giải thích của phương án', () => {
        expect(readDesignInfo({ sellingPrice: '3.00' }, 'Của phương án').explanation).toBe('Của phương án');
        expect(readDesignInfo(null, null)).toEqual({
            explanation: null,
            materialCost: null,
            laborCost: null,
            sellingPrice: null,
        });
    });
});
