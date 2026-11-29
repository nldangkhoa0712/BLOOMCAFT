import { Badge, Box, Heading, HStack, Input, Table, Text } from '@chakra-ui/react'
import { Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminSelect } from '@/features/admin/components/AdminSelect'
import { useRecipeListQuery } from '@/features/admin/hooks/useAdminRecipes'
import { useUrlSearchField } from '@/features/admin/hooks/useUrlSearchField'
import { readRecipeParams, recipeSourceLabels, recipeSourceValues } from '@/features/admin/utils/adminRecipeHelpers'
import { Pagination } from '@/features/catalog/components/Pagination'
import { formatDateTime } from '@/shared/lib/formatDate'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

export function AdminRecipesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readRecipeParams(searchParams)
  const recipesQuery = useRecipeListQuery(params)
  const [searchDraft, setSearchDraft] = useUrlSearchField(searchParams, setSearchParams)

  function updateParams(changes: Partial<Record<'page' | 'source', string>>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  const recipes = recipesQuery.data?.recipes ?? []
  const filtered = Boolean(params.search || params.source)

  return (
    <Box as="section">
      <HStack flexWrap="wrap" gap="3" justify="space-between" mb="6">
        <Box>
          <Heading as="h1" color="text.heading" size="2xl">
            Công thức bó hoa
          </Heading>
          <Text color="text.muted" mt="1">
            Công thức nguyên liệu để làm từng bó hoa, kèm chi phí và giá bán.
          </Text>
        </Box>
        <PrimaryButton asChild>
          <Link to="/admin/recipes/new">
            <Plus aria-hidden size={18} />
            Tạo công thức
          </Link>
        </PrimaryButton>
      </HStack>

      <Box
        alignItems={{ base: 'stretch', md: 'center' }}
        display="flex"
        flexDirection={{ base: 'column', md: 'row' }}
        gap="3"
        mb="4"
      >
        <Input
          aria-label="Tìm công thức theo tên hoặc mã"
          bg="surface.card"
          borderColor="border.default"
          flex="1"
          onChange={(event) => setSearchDraft(event.target.value)}
          placeholder="Tìm theo tên hoặc mã"
          type="search"
          value={searchDraft}
          _focusVisible={{ borderColor: 'primary.main', outlineColor: 'primary.main' }}
        />
        <Box w={{ base: 'full', md: '14rem' }}>
          <AdminSelect
            aria-label="Lọc theo nguồn công thức"
            onChange={(event) => updateParams({ source: event.currentTarget.value })}
            value={params.source ?? ''}
          >
            <option value="">Tất cả nguồn</option>
            {recipeSourceValues.map((source) => (
              <option key={source} value={source}>
                {recipeSourceLabels[source]}
              </option>
            ))}
          </AdminSelect>
        </Box>
      </Box>

      <Box
        aria-busy={recipesQuery.isFetching}
        bg="surface.card"
        borderColor="border.default"
        borderRadius="xl"
        borderWidth="1px"
        overflowX="auto"
      >
        {recipesQuery.isPending ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            Đang tải danh sách công thức…
          </Text>
        ) : recipesQuery.isError ? (
          <Box p="8" textAlign="center">
            <Text color="text.body" mb="4">
              {recipesQuery.error.message}
            </Text>
            <PrimaryButton onClick={() => recipesQuery.refetch()}>Thử lại</PrimaryButton>
          </Box>
        ) : recipes.length === 0 ? (
          <Text color="text.muted" p="8" role="status" textAlign="center">
            {filtered ? 'Không có công thức phù hợp.' : 'Chưa có công thức nào. Hãy tạo công thức đầu tiên.'}
          </Text>
        ) : (
          <Table.Root opacity={recipesQuery.isPlaceholderData ? 0.6 : 1} size="md">
            <Table.Caption srOnly>Danh sách công thức bó hoa</Table.Caption>
            <Table.Header>
              <Table.Row bg="background.secondary">
                <Table.ColumnHeader color="text.heading">Công thức</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading">Nguồn</Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Nguyên liệu
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Sản phẩm
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Chi phí nguyên liệu
                </Table.ColumnHeader>
                <Table.ColumnHeader color="text.heading" textAlign="end">
                  Giá bán
                </Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {recipes.map((recipe) => (
                <Table.Row bg="transparent" key={recipe.id}>
                  <Table.Cell>
                    <Link
                      className="font-semibold text-text-heading no-underline hover:text-primary-main focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-main"
                      to={`/admin/recipes/${recipe.id}`}
                    >
                      {recipe.name}
                    </Link>
                    <Text color="text.muted" fontSize="xs">
                      {recipe.recipeCode} · {formatDateTime(recipe.createdAt)}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    <Badge
                      {...(recipe.recipeSource === 'STANDARD'
                        ? { bg: 'primary.soft', borderColor: 'primary.main', color: 'primary.onSoft' }
                        : { bg: 'accent.peach', borderColor: 'accent.peach', color: 'accent.onPeach' })}
                      borderRadius="full"
                      borderWidth="1px"
                      px="2.5"
                      py="0.5"
                    >
                      {recipeSourceLabels[recipe.recipeSource]}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {recipe.itemCount}
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {recipe.productCount}
                  </Table.Cell>
                  <Table.Cell color="text.body" textAlign="end">
                    {formatVnd(recipe.materialCost)}
                  </Table.Cell>
                  <Table.Cell color="text.heading" fontWeight="semibold" textAlign="end">
                    {formatVnd(recipe.sellingPrice)}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Box>

      {recipesQuery.data ? (
        <Box mt="6">
          <Pagination
            meta={recipesQuery.data.meta}
            onPageChange={(page) => {
              updateParams({ page: String(page) })
              window.scrollTo({ top: 0 })
            }}
          />
        </Box>
      ) : null}
    </Box>
  )
}
