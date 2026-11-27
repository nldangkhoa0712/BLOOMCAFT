import { z } from 'zod';
import { MAX_CART_LINE_QUANTITY } from './cart.rules';

const quantitySchema = z.number().int().min(1).max(MAX_CART_LINE_QUANTITY);

export const addCartItemSchema = z
    .object({
        productId: z.string().uuid(),
        quantity: quantitySchema.default(1),
    })
    .strict();

export const updateCartItemSchema = z.object({ quantity: quantitySchema }).strict();

export const cartProductParamsSchema = z.object({ productId: z.string().uuid() });

export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
