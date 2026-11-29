import { Badge, Box, Button, Checkbox, chakra, Field, Heading, HStack, Input, Text, VStack } from '@chakra-ui/react'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FieldPath } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { ConfirmDialog } from '@/features/admin/components/ConfirmDialog'
import { RecipeProductsCard } from '@/features/admin/components/RecipeProductsCard'
import { useIngredientListQuery } from '@/features/admin/hooks/useAdminInventory'
import {
  useCreateRecipeMutation,
  useDeleteRecipeMutation,
  useRecipeQuery,
  useSetRecipeProductsMutation,
  useUpdateRecipeMutation,
} from '@/features/admin/hooks/useAdminRecipes'
import {
  type RecipeFormValues,
  emptyRecipeForm,
  emptyRecipeItem,
  recipeFormFields,
  recipeFormSchema,
  recipeToFormValues,
  toCreateRecipePayload,
  toUpdateRecipePayload,
} from '@/features/admin/schemas/recipeSchemas'
import type { RecipeDetail } from '@/features/admin/types/adminRecipe'
import { formatQuantity } from '@/features/admin/utils/adminInventoryHelpers'
import {
  MAX_RECIPE_ITEMS,
  estimateMargin,
  estimateMaterialCost,
  recipeSourceLabels,
} from '@/features/admin/utils/adminRecipeHelpers'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { normalizeApiError } from '@/shared/api/errors'
import { useFieldArray, useForm, zodResolver } from '@/shared/forms/schema'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

interface IngredientOption {
  active: boolean
  id: string
  name: string
  unit: string
  unitCost: string
}

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
  _invalid: { borderColor: 'primary.main' },
} as const

/** Thẻ fieldset gốc: thuộc tính disabled khoá mọi ô nhập bên trong cùng lúc (dùng cho công thức chỉ để xem). */
const Fieldset = chakra('fieldset', { base: { border: '0', display: 'grid', gap: '6', m: '0', minW: '0', p: '0' } })

const cardProps = {
  bg: 'surface.card',
  borderColor: 'border.default',
  borderRadius: 'xl',
  borderWidth: '1px',
} as const

export function AdminRecipeFormPage() {
  const { recipeId } = useParams()
  const recipeQuery = useRecipeQuery(recipeId)

  if (recipeId && recipeQuery.isPending) {
    return (
      <Text color="text.muted" py="16" role="status" textAlign="center">
        Đang tải công thức…
      </Text>
    )
  }

  if (recipeId && recipeQuery.isError) {
    const notFound = normalizeApiError(recipeQuery.error).code === 'RECIPE_NOT_FOUND'

    return (
      <Box py="16" role="alert" textAlign="center">
        <Heading as="h1" color="text.heading" size="2xl">
          {notFound ? 'Không tìm thấy công thức' : 'Không tải được công thức'}
        </Heading>
        <Text color="text.muted" mt="2">
          {recipeQuery.error.message}
        </Text>
        {notFound ? (
          <PrimaryButton asChild mt="6">
            <Link to="/admin/recipes">Về danh sách công thức</Link>
          </PrimaryButton>
        ) : (
          <PrimaryButton mt="6" onClick={() => recipeQuery.refetch()}>
            Thử lại
          </PrimaryButton>
        )}
      </Box>
    )
  }

  if (recipeId && !recipeQuery.data) return null

  // Đổi key khi dữ liệu server đổi để form nạp lại giá trị mới (sau khi lưu hoặc gắn sản phẩm).
  const formKey = recipeQuery.data ? `${recipeQuery.data.id}-${recipeQuery.dataUpdatedAt}` : 'new'

  return <RecipeForm key={formKey} recipe={recipeQuery.data} />
}

function RecipeForm({ recipe }: { recipe: RecipeDetail | undefined }) {
  const navigate = useNavigate()
  const isEdit = Boolean(recipe)
  const editable = recipe?.editable ?? true

  const ingredientsQuery = useIngredientListQuery({ limit: 100, page: 1 })
  const createRecipe = useCreateRecipeMutation()
  const updateRecipe = useUpdateRecipeMutation(recipe?.id ?? '')
  const deleteRecipe = useDeleteRecipeMutation(recipe?.id ?? '')
  const setProducts = useSetRecipeProductsMutation(recipe?.id ?? '')

  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const form = useForm<RecipeFormValues>({
    defaultValues: recipe ? recipeToFormValues(recipe) : emptyRecipeForm,
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(recipeFormSchema),
  })
  const {
    clearErrors,
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    setValue,
    watch,
  } = form
  const { append, fields, remove } = useFieldArray({ control, name: 'items' })

  // Nguyên liệu để chọn: đang dùng, cộng các nguyên liệu đã có trong công thức (kể cả đã ngừng dùng) để không bị mất.
  const options = useMemo(() => {
    const byId = new Map<string, IngredientOption>()
    for (const ingredient of ingredientsQuery.data?.items ?? []) {
      if (!ingredient.isActive) continue
      byId.set(ingredient.id, {
        active: true,
        id: ingredient.id,
        name: ingredient.name,
        unit: ingredient.unit,
        unitCost: ingredient.unitCost,
      })
    }
    for (const item of recipe?.items ?? []) {
      if (byId.has(item.ingredientId)) continue
      byId.set(item.ingredientId, {
        active: item.active,
        id: item.ingredientId,
        name: item.name,
        unit: item.unit,
        unitCost: item.currentUnitCost,
      })
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  }, [ingredientsQuery.data, recipe])
  const optionById = useMemo(() => new Map(options.map((option) => [option.id, option])), [options])
  const stockById = useMemo(() => new Map((recipe?.items ?? []).map((item) => [item.ingredientId, item])), [recipe])

  const watched = watch()
  const materialCost = estimateMaterialCost(
    watched.items.map((item) => ({ quantity: item.quantity, unitCost: optionById.get(item.ingredientId)?.unitCost })),
  )
  const laborParsed = Number(watched.laborCost.trim().replace(',', '.'))
  const sellingParsed = Number(watched.sellingPrice.trim().replace(',', '.'))
  const labor = watched.laborCost.trim() !== '' && Number.isFinite(laborParsed) ? laborParsed : null
  const selling = watched.sellingPrice.trim() !== '' && Number.isFinite(sellingParsed) ? sellingParsed : null
  const margin = estimateMargin({ labor, material: materialCost, selling })

  const submit = async (values: RecipeFormValues) => {
    setFormError(null)
    setNotice(null)

    try {
      if (recipe) {
        await updateRecipe.mutateAsync(toUpdateRecipePayload(values))
        setNotice('Đã lưu công thức. Chi phí nguyên liệu được tính lại theo đơn giá hiện tại.')
      } else {
        const created = await createRecipe.mutateAsync(toCreateRecipePayload(values))
        navigate(`/admin/recipes/${created.id}`, { replace: true })
      }
    } catch (error) {
      const apiError = normalizeApiError(error)
      let mapped = false

      for (const [path, message] of Object.entries(apiError.fieldIssues ?? {})) {
        const isTopLevel = (recipeFormFields as readonly string[]).includes(path)
        if (isTopLevel || /^items\.\d+\.(ingredientId|quantity)$/.test(path)) {
          setError(path as FieldPath<RecipeFormValues>, { message, type: 'server' })
          mapped = true
        }
      }
      if (apiError.code === 'RECIPE_CODE_EXISTS') {
        setError('recipeCode', { message: apiError.message, type: 'server' })
        mapped = true
      }
      if (!mapped) setFormError(apiError.message)
    }
  }

  async function handleDelete() {
    try {
      await deleteRecipe.mutateAsync()
      navigate('/admin/recipes', { replace: true })
    } catch (error) {
      setFormError(normalizeApiError(error).message)
      setConfirmDelete(false)
    }
  }

  const clearServer = (field: FieldPath<RecipeFormValues>) => {
    setFormError(null)
    if (form.formState.errors[field as keyof RecipeFormValues]?.type === 'server') clearErrors(field)
  }

  return (
    <Box as="section">
      <Link
        className="mb-4 inline-block text-sm text-text-muted no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
        to="/admin/recipes"
      >
        ← Danh sách công thức
      </Link>

      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            {recipe ? recipe.name : 'Tạo công thức mới'}
          </Heading>
          {recipe ? (
            <Text color="text.muted" fontSize="sm" mt="1">
              {recipe.recipeCode} · {recipeSourceLabels[recipe.recipeSource]}
            </Text>
          ) : null}
        </Box>
        {recipe ? (
          <Badge
            {...(recipe.feasibleNow
              ? { bg: 'accent.sage', borderColor: 'accent.sage', color: 'accent.onSage' }
              : { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' })}
            borderRadius="full"
            borderWidth="1px"
            px="2.5"
            py="0.5"
          >
            {recipe.feasibleNow ? 'Đủ nguyên liệu để làm' : 'Thiếu nguyên liệu'}
          </Badge>
        ) : null}
      </HStack>

      {!editable ? (
        <Text bg="background.secondary" borderColor="border.default" borderRadius="lg" borderWidth="1px" color="text.body" fontSize="sm" mb="4" p="3">
          Công thức do AI tạo chỉ để xem, không sửa hoặc xóa được.
        </Text>
      ) : null}
      <Box aria-live="polite" role="status">
        {notice ? (
          <Text bg="accent.sage" borderRadius="lg" color="accent.onSage" fontSize="sm" mb="4" p="3">
            {notice}
          </Text>
        ) : null}
      </Box>
      {formError ? (
        <Box mb="4">
          <FormErrorAlert message={formError} />
        </Box>
      ) : null}

      <form noValidate onSubmit={handleSubmit(submit)}>
        <Box
          alignItems="start"
          display="grid"
          gap={{ base: '6', lg: '8' }}
          gridTemplateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) 22rem' }}
        >
          <Fieldset disabled={!editable || isSubmitting}>
            <Box {...cardProps} p={{ base: '4', md: '6' }}>
              <Heading as="h2" color="text.heading" mb="4" size="lg">
                Thông tin công thức
              </Heading>
              <VStack align="stretch" gap="4">
                <Field.Root invalid={Boolean(errors.recipeCode)} required>
                  <Field.Label color="text.body" fontWeight="semibold">
                    Mã công thức <Field.RequiredIndicator />
                  </Field.Label>
                  <Input
                    {...register('recipeCode', { onChange: () => clearServer('recipeCode') })}
                    {...inputStyle}
                    bg={isEdit ? 'background.secondary' : 'surface.card'}
                    readOnly={isEdit}
                  />
                  {errors.recipeCode ? (
                    <Field.ErrorText color="primary.main">{errors.recipeCode.message}</Field.ErrorText>
                  ) : (
                    <Field.HelperText color="text.muted">
                      {isEdit ? 'Mã không đổi được sau khi tạo.' : 'Ví dụ BH-HONG-PASTEL. Chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang.'}
                    </Field.HelperText>
                  )}
                </Field.Root>

                <Field.Root invalid={Boolean(errors.name)} required>
                  <Field.Label color="text.body" fontWeight="semibold">
                    Tên công thức <Field.RequiredIndicator />
                  </Field.Label>
                  <Input {...register('name', { onChange: () => clearServer('name') })} {...inputStyle} />
                  {errors.name ? <Field.ErrorText color="primary.main">{errors.name.message}</Field.ErrorText> : null}
                </Field.Root>

                <Box display="grid" gap="4" gridTemplateColumns={{ base: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }}>
                  <Field.Root invalid={Boolean(errors.laborCost)} required>
                    <Field.Label color="text.body" fontWeight="semibold">
                      Tiền công (VND) <Field.RequiredIndicator />
                    </Field.Label>
                    <Input
                      {...register('laborCost', { onChange: () => clearServer('laborCost') })}
                      {...inputStyle}
                      inputMode="decimal"
                    />
                    {errors.laborCost ? (
                      <Field.ErrorText color="primary.main">{errors.laborCost.message}</Field.ErrorText>
                    ) : null}
                  </Field.Root>
                  <Field.Root invalid={Boolean(errors.sellingPrice)} required>
                    <Field.Label color="text.body" fontWeight="semibold">
                      Giá bán (VND) <Field.RequiredIndicator />
                    </Field.Label>
                    <Input
                      {...register('sellingPrice', { onChange: () => clearServer('sellingPrice') })}
                      {...inputStyle}
                      inputMode="decimal"
                    />
                    {errors.sellingPrice ? (
                      <Field.ErrorText color="primary.main">{errors.sellingPrice.message}</Field.ErrorText>
                    ) : null}
                  </Field.Root>
                </Box>
              </VStack>
            </Box>

            <Box {...cardProps} p={{ base: '4', md: '6' }}>
              <HStack justify="space-between" mb="4">
                <Heading as="h2" color="text.heading" size="lg">
                  Nguyên liệu
                </Heading>
                <Button
                  borderColor="border.default"
                  color="text.body"
                  disabled={fields.length >= MAX_RECIPE_ITEMS}
                  onClick={() => append({ ...emptyRecipeItem })}
                  size="sm"
                  variant="outline"
                >
                  <Plus aria-hidden size={16} />
                  Thêm nguyên liệu
                </Button>
              </HStack>

              {typeof errors.items?.message === 'string' ? (
                <Text color="primary.main" fontSize="sm" mb="3" role="alert">
                  {errors.items.message}
                </Text>
              ) : null}
              {ingredientsQuery.isError ? (
                <Text color="primary.main" fontSize="sm" mb="3" role="alert">
                  Không tải được danh sách nguyên liệu. Hãy tải lại trang.
                </Text>
              ) : null}

              <VStack align="stretch" as="ul" gap="4" listStyleType="none" m="0" p="0">
                {fields.map((field, index) => {
                  const selected = optionById.get(watched.items[index]?.ingredientId ?? '')
                  const stock = stockById.get(watched.items[index]?.ingredientId ?? '')
                  const itemErrors = errors.items?.[index]

                  return (
                    <Box
                      as="li"
                      borderColor="border.default"
                      borderRadius="lg"
                      borderWidth="1px"
                      key={field.id}
                      p="3"
                    >
                      <Box
                        alignItems="start"
                        display="grid"
                        gap="3"
                        gridTemplateColumns={{ base: '1fr', sm: 'minmax(0, 1fr) 9rem' }}
                      >
                        <Field.Root invalid={Boolean(itemErrors?.ingredientId)}>
                          <Field.Label color="text.body" fontSize="sm" fontWeight="semibold">
                            Nguyên liệu {index + 1}
                          </Field.Label>
                          <AdminSelect
                            {...register(`items.${index}.ingredientId`, {
                              onChange: () => clearServer(`items.${index}.ingredientId`),
                            })}
                          >
                            <option value="">— Chọn nguyên liệu —</option>
                            {options.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.name}
                                {option.active ? '' : ' (đã ngừng dùng)'}
                              </option>
                            ))}
                          </AdminSelect>
                          {itemErrors?.ingredientId ? (
                            <Field.ErrorText color="primary.main">{itemErrors.ingredientId.message}</Field.ErrorText>
                          ) : null}
                        </Field.Root>

                        <Field.Root invalid={Boolean(itemErrors?.quantity)}>
                          <Field.Label color="text.body" fontSize="sm" fontWeight="semibold">
                            Số lượng{selected ? ` (${selected.unit})` : ''}
                          </Field.Label>
                          <Input
                            {...register(`items.${index}.quantity`, {
                              onChange: () => clearServer(`items.${index}.quantity`),
                            })}
                            {...inputStyle}
                            inputMode="decimal"
                          />
                          {itemErrors?.quantity ? (
                            <Field.ErrorText color="primary.main">{itemErrors.quantity.message}</Field.ErrorText>
                          ) : null}
                        </Field.Root>
                      </Box>

                      <HStack flexWrap="wrap" gap="3" justify="space-between" mt="3">
                        <Checkbox.Root
                          checked={watched.items[index]?.isSubstitution ?? false}
                          onCheckedChange={(event) =>
                            setValue(`items.${index}.isSubstitution`, event.checked === true, { shouldDirty: true })
                          }
                        >
                          <Checkbox.HiddenInput />
                          <Checkbox.Control
                            borderColor="border.default"
                            color="primary.onSoft"
                            _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}
                          >
                            <Checkbox.Indicator />
                          </Checkbox.Control>
                          <Checkbox.Label color="text.body">Nguyên liệu thay thế</Checkbox.Label>
                        </Checkbox.Root>
                        <Button
                          aria-label={`Xóa nguyên liệu ${index + 1} khỏi công thức`}
                          color="text.muted"
                          disabled={fields.length <= 1}
                          onClick={() => remove(index)}
                          size="xs"
                          variant="ghost"
                          _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                        >
                          <Trash2 aria-hidden size={14} />
                          Xóa
                        </Button>
                      </HStack>

                      {selected ? (
                        <Text color="text.muted" fontSize="xs" mt="2">
                          Đơn giá {formatVnd(selected.unitCost)} / {selected.unit}
                          {stock
                            ? ` · Tồn khả dụng ${formatQuantity(stock.availableQty)} ${selected.unit}${stock.enough ? '' : ' (không đủ)'}`
                            : ''}
                        </Text>
                      ) : null}
                    </Box>
                  )
                })}
              </VStack>
            </Box>
          </Fieldset>

          <Box display="grid" gap="6">
            <Box {...cardProps} aria-labelledby="recipe-cost-heading" as="section" p="5">
              <Heading as="h2" color="text.heading" id="recipe-cost-heading" size="lg">
                Chi phí dự kiến
              </Heading>
              <Box display="grid" gap="2" mt="4">
                <HStack justify="space-between">
                  <Text color="text.body">Nguyên liệu</Text>
                  <Text color="text.heading">{formatVnd(String(materialCost))}</Text>
                </HStack>
                <HStack justify="space-between">
                  <Text color="text.body">Tiền công</Text>
                  <Text color="text.heading">{labor === null ? '—' : formatVnd(String(labor))}</Text>
                </HStack>
                <HStack borderColor="border.default" borderTopWidth="1px" justify="space-between" pt="2">
                  <Text color="text.body">Giá bán</Text>
                  <Text color="text.heading" fontWeight="semibold">
                    {selling === null ? '—' : formatVnd(String(selling))}
                  </Text>
                </HStack>
                <HStack justify="space-between">
                  <Text color="text.body">Lợi nhuận gộp</Text>
                  <Text color={margin !== null && margin < 0 ? 'primary.main' : 'text.heading'} fontWeight="semibold">
                    {margin === null ? '—' : formatVnd(String(margin))}
                  </Text>
                </HStack>
              </Box>
              {margin !== null && margin < 0 ? (
                <Text color="text.heading" fontSize="sm" mt="3" role="alert">
                  Giá bán đang thấp hơn chi phí nguyên liệu và tiền công.
                </Text>
              ) : null}
              <Text color="text.muted" fontSize="xs" mt="3">
                Số liệu để tham khảo khi soạn. Khi lưu, hệ thống tự tính lại chi phí nguyên liệu theo đơn giá hiện tại.
              </Text>
              {recipe ? (
                <Text color="text.muted" fontSize="xs" mt="2">
                  Chi phí nguyên liệu đã lưu: {formatVnd(recipe.materialCost)}
                </Text>
              ) : null}
            </Box>

            {editable ? (
              <Box display="grid" gap="3">
                <PrimaryButton loading={isSubmitting} loadingText="Đang lưu…" size="lg" type="submit" w="full">
                  {recipe ? 'Lưu công thức' : 'Tạo công thức'}
                </PrimaryButton>
                {recipe ? (
                  <Button
                    borderColor="border.default"
                    color="text.body"
                    disabled={isSubmitting}
                    onClick={() => {
                      setFormError(null)
                      setConfirmDelete(true)
                    }}
                    type="button"
                    variant="outline"
                    w="full"
                    _hover={{ bg: 'accent.peach', color: 'accent.onPeach' }}
                  >
                    Xóa công thức
                  </Button>
                ) : null}
              </Box>
            ) : null}
          </Box>
        </Box>
      </form>

      {recipe && editable ? (
        <Box mt="6">
          <RecipeProductsCard
            key={recipe.products.map((link) => `${link.productId}:${link.isDefault}`).join(',')}
            links={recipe.products}
            onSave={async (products) => {
              await setProducts.mutateAsync({ products })
            }}
          />
        </Box>
      ) : null}

      {recipe && recipe.products.length > 0 && !editable ? (
        <Box {...cardProps} mt="6" p="5">
          <Heading as="h2" color="text.heading" size="lg">
            Sản phẩm dùng công thức này
          </Heading>
          <VStack align="stretch" as="ul" gap="1" listStyleType="none" m="0" mt="3" p="0">
            {recipe.products.map((link) => (
              <Text as="li" color="text.body" key={link.productId}>
                {link.name} ({link.sku}){link.isDefault ? ' · mặc định' : ''}
              </Text>
            ))}
          </VStack>
        </Box>
      ) : null}

      <ConfirmDialog
        confirmLabel="Xóa công thức"
        description="Công thức và danh sách nguyên liệu của nó sẽ bị xóa. Không thể xóa khi công thức còn gắn với sản phẩm."
        loading={deleteRecipe.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
        open={confirmDelete}
        title="Xóa công thức này?"
      />
    </Box>
  )
}
