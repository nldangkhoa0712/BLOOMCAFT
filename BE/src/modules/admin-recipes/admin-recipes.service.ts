import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import { isUniqueViolation } from '../../utils/db-error';
import { toThousandths } from '../admin-ingredients/admin-ingredients.rules';
import * as repository from './admin-recipes.repository';
import type {
    RecipeItemRow,
    RecipeListRow,
    RecipeProductRow,
    RecipeRow,
} from './admin-recipes.repository';
import { isEditableSource, isFeasible } from './admin-recipes.rules';
import type {
    CreateRecipeInput,
    RecipeListQuery,
    SetRecipeProductsInput,
    UpdateRecipeInput,
} from './admin-recipes.schema';

export interface RecipeSummaryView extends RecipeRow {
    itemCount: number;
    productCount: number;
}

export interface RecipeItemView extends RecipeItemRow {
    /** Tồn khả dụng đủ cho số lượng yêu cầu của dòng này. */
    enough: boolean;
}

export interface RecipeDetailView extends RecipeRow {
    items: RecipeItemView[];
    products: RecipeProductRow[];
    /** Làm được ngay theo tồn kho hiện tại (khác `isFeasible` là giá trị lưu lúc tạo hoặc sửa). */
    feasibleNow: boolean;
    editable: boolean;
}

export function buildRecipeSummary(row: RecipeListRow): RecipeSummaryView {
    return { ...row };
}

export function buildRecipeDetail(detail: {
    recipe: RecipeRow;
    items: RecipeItemRow[];
    products: RecipeProductRow[];
}): RecipeDetailView {
    const items = detail.items.map(
        (item): RecipeItemView => ({
            ...item,
            enough: item.active && toThousandths(item.availableQty) >= toThousandths(item.quantity),
        }),
    );

    return {
        ...detail.recipe,
        items,
        products: detail.products,
        feasibleNow: isFeasible(detail.items),
        editable: isEditableSource(detail.recipe.recipeSource),
    };
}

const recipeNotFound = (): ApiError => new ApiError(404, 'RECIPE_NOT_FOUND', 'Không tìm thấy công thức');
const recipeReadOnly = (): ApiError =>
    new ApiError(422, 'RECIPE_READ_ONLY', 'Công thức do AI tạo chỉ để xem, không sửa hoặc xóa được');

function paginate(total: number, page: number, limit: number): PaginationMeta {
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return {
        page,
        limit,
        totalItems: total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
    };
}

/** Lỗi nguyên liệu dùng chung cho tạo và sửa công thức. */
function ingredientError(result: { status: 'INGREDIENT_NOT_FOUND' | 'INGREDIENT_INACTIVE'; ingredientIds: string[] }): ApiError {
    if (result.status === 'INGREDIENT_NOT_FOUND') {
        return new ApiError(422, 'INGREDIENT_NOT_FOUND', 'Có nguyên liệu không tồn tại', {
            ingredientIds: result.ingredientIds,
        });
    }
    return new ApiError(422, 'INGREDIENT_INACTIVE', 'Có nguyên liệu đã ngừng sử dụng, không thể đưa vào công thức', {
        ingredientIds: result.ingredientIds,
    });
}

export async function listRecipes(
    query: RecipeListQuery,
): Promise<{ recipes: RecipeSummaryView[]; meta: PaginationMeta }> {
    const { rows, total } = await repository.findRecipesPage(query);
    return { recipes: rows.map(buildRecipeSummary), meta: paginate(total, query.page, query.limit) };
}

export async function getRecipe(recipeId: string): Promise<RecipeDetailView> {
    const detail = await repository.findRecipeDetail(recipeId);
    if (!detail) throw recipeNotFound();
    return buildRecipeDetail(detail);
}

export async function createRecipe(input: CreateRecipeInput): Promise<RecipeDetailView> {
    try {
        const result = await repository.createRecipe(input);
        if (result.status !== 'OK') throw ingredientError(result);
        return await getRecipe(result.recipeId);
    } catch (error) {
        if (isUniqueViolation(error, 'bouquet_recipes_recipe_code_key')) {
            throw new ApiError(409, 'RECIPE_CODE_EXISTS', 'Mã công thức đã tồn tại');
        }
        throw error;
    }
}

export async function updateRecipe(recipeId: string, input: UpdateRecipeInput): Promise<RecipeDetailView> {
    const result = await repository.updateRecipe(recipeId, input);

    switch (result.status) {
        case 'OK':
            return getRecipe(recipeId);
        case 'RECIPE_NOT_FOUND':
            throw recipeNotFound();
        case 'RECIPE_READ_ONLY':
            throw recipeReadOnly();
        case 'INGREDIENT_NOT_FOUND':
        case 'INGREDIENT_INACTIVE':
            throw ingredientError(result);
    }
}

export async function deleteRecipe(recipeId: string): Promise<void> {
    const result = await repository.deleteRecipe(recipeId);

    switch (result.status) {
        case 'OK':
            return;
        case 'RECIPE_NOT_FOUND':
            throw recipeNotFound();
        case 'RECIPE_READ_ONLY':
            throw recipeReadOnly();
        case 'RECIPE_IN_USE':
            throw new ApiError(
                409,
                'RECIPE_IN_USE',
                `Công thức đang được dùng cho ${result.productCount} sản phẩm. Hãy gỡ khỏi sản phẩm trước khi xóa`,
                { productCount: result.productCount },
            );
    }
}

export async function setRecipeProducts(recipeId: string, input: SetRecipeProductsInput): Promise<RecipeDetailView> {
    const result = await repository.setRecipeProducts(recipeId, input);

    switch (result.status) {
        case 'OK':
            return getRecipe(recipeId);
        case 'RECIPE_NOT_FOUND':
            throw recipeNotFound();
        case 'PRODUCT_NOT_FOUND':
            throw new ApiError(422, 'PRODUCT_NOT_FOUND', 'Có sản phẩm không tồn tại hoặc đã bị xóa', {
                productIds: result.productIds,
            });
    }
}
