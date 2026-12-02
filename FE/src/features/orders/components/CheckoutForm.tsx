import { Badge, Box, Checkbox, chakra, Field, Heading, HStack, Input, Text, Textarea, VStack } from '@chakra-ui/react'
import { useMemo, useState, type ReactNode } from 'react'
import type { FieldPath } from 'react-hook-form'
import { Link } from 'react-router-dom'

import { AddressFieldsGroup } from '@/features/addresses/components/AddressFieldsGroup'
import type { Address } from '@/features/addresses/types/address'
import { formatAddressLine } from '@/features/addresses/utils/formatAddress'
import { ProductImagePlaceholder } from '@/features/catalog/components/ProductCard'
import { FormErrorAlert } from '@/features/identity/components/FormErrorAlert'
import { parseIngredientIssues, parseStockIssues } from '@/features/orders/api/orderService'
import {
  type CheckoutFormValues,
  NEW_ADDRESS_VALUE,
  createCheckoutSchema,
  defaultCheckoutValues,
  toCreateOrderPayload,
} from '@/features/orders/schemas/checkoutSchema'
import type { CheckoutQuote, CreateOrderPayload, IngredientIssue, StockIssue } from '@/features/orders/types/order'
import { ingredientIssueText } from '@/features/orders/utils/ingredientIssue'
import { amountToFreeShipping, paymentMethodLabels } from '@/features/orders/utils/orderStatus'
import { normalizeApiError } from '@/shared/api/errors'
import { FormProvider, useForm, zodResolver } from '@/shared/forms/schema'
import { formatVnd } from '@/shared/lib/formatPrice'
import { PrimaryButton } from '@/shared/ui/PrimaryButton'

const RadioInput = chakra('input', { base: { accentColor: 'primary.main', flexShrink: 0, mt: '1' } })

const inputStyle = {
  bg: 'surface.card',
  borderColor: 'border.default',
  _focusVisible: { borderColor: 'primary.main', outlineColor: 'primary.main' },
  _invalid: { borderColor: 'primary.main' },
} as const

const PAYMENT_CHOICES = [
  { hint: 'Trả tiền mặt cho người giao hàng khi nhận hoa.', value: 'COD' },
  { hint: 'Trả ngay bằng thẻ ATM nội địa, QR hoặc ví qua cổng VNPay. Cần thanh toán trong 15 phút.', value: 'VNPAY' },
] as const

interface CheckoutFormProps {
  addresses: Address[]
  /** Lời giải thích khi không đặt được. Mặc định nói về giỏ hàng; trang đặt mua thiết kế AI truyền nội dung riêng. */
  blockedNotice?: ReactNode
  /** Ném lỗi nếu đặt hàng thất bại; form tự hiển thị lỗi. */
  onSubmit: (payload: CreateOrderPayload) => Promise<void>
  quote: CheckoutQuote
}

function Section({ children, step, title }: { children: ReactNode; step: number; title: string }) {
  return (
    <Box
      as="section"
      bg="surface.card"
      borderColor="border.default"
      borderRadius="2xl"
      borderWidth="1px"
      p={{ base: '4', md: '6' }}
    >
      <HStack gap="3" mb="4">
        <Box
          alignItems="center"
          aria-hidden="true"
          bg="primary.soft"
          borderColor="primary.main"
          borderRadius="full"
          borderWidth="1px"
          color="primary.onSoft"
          display="flex"
          fontSize="sm"
          fontWeight="semibold"
          h="7"
          justifyContent="center"
          w="7"
        >
          {step}
        </Box>
        <Heading as="h2" color="text.heading" size="lg">
          {title}
        </Heading>
      </HStack>
      {children}
    </Box>
  )
}

function stockIssueText(issue: StockIssue): string {
  switch (issue.status) {
    case 'UNAVAILABLE':
      return `${issue.name}: sản phẩm hiện không còn được bán`
    case 'OUT_OF_STOCK':
      return `${issue.name}: đã hết hàng`
    case 'INSUFFICIENT_STOCK':
      return `${issue.name}: bạn chọn ${issue.requestedQuantity}, hiện chỉ còn ${issue.maxQuantity}`
  }
}

export function CheckoutForm({ addresses, blockedNotice, onSubmit, quote }: CheckoutFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const [stockIssues, setStockIssues] = useState<StockIssue[]>([])
  const [ingredientIssues, setIngredientIssues] = useState<IngredientIssue[]>([])

  const schema = useMemo(
    () => createCheckoutSchema({ max: quote.maxDeliveryDate, min: quote.minDeliveryDate }),
    [quote.maxDeliveryDate, quote.minDeliveryDate],
  )

  const form = useForm<CheckoutFormValues>({
    defaultValues: defaultCheckoutValues({
      defaultAddressId: (addresses.find((address) => address.isDefault) ?? addresses[0])?.id ?? NEW_ADDRESS_VALUE,
      deliveryDate: quote.minDeliveryDate,
    }),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    resolver: zodResolver(schema),
  })
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
    setValue,
    watch,
  } = form

  const addressId = watch('addressId')
  const saveAddress = watch('saveAddress')
  const paymentMethod = watch('paymentMethod')
  const payOnline = paymentMethod === 'VNPAY'
  const isNewAddress = addressId === NEW_ADDRESS_VALUE
  const blocked = quote.cart.hasIssues || quote.cart.items.length === 0
  const freeShippingGap = amountToFreeShipping(quote.subtotal, quote.freeShippingThreshold)
  const shippingIsFree = Number(quote.shippingFee) === 0

  const submit = async (values: CheckoutFormValues) => {
    setFormError(null)
    setStockIssues([])
    setIngredientIssues([])

    try {
      await onSubmit(toCreateOrderPayload(values))
    } catch (error) {
      const apiError = normalizeApiError(error)

      if (apiError.code === 'INSUFFICIENT_INGREDIENTS') {
        setIngredientIssues(parseIngredientIssues(apiError.details))
        setFormError(apiError.message)
        return
      }

      if (apiError.code === 'INSUFFICIENT_STOCK') {
        setStockIssues(parseStockIssues(apiError.details))
        setFormError(apiError.message)
        return
      }

      let mapped = false
      for (const [path, message] of Object.entries(apiError.fieldIssues ?? {})) {
        if (path === 'deliveryDate' || path === 'deliveryNote' || path.startsWith('address.')) {
          setError(path as FieldPath<CheckoutFormValues>, { message, type: 'server' })
          mapped = true
        }
      }
      if (!mapped) setFormError(apiError.message)
    }
  }

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={handleSubmit(submit)}>
        <Box
          alignItems="start"
          display="grid"
          gap={{ base: '6', lg: '10' }}
          gridTemplateColumns={{ base: '1fr', lg: 'minmax(0, 1fr) 24rem' }}
        >
          <VStack align="stretch" gap="5">
            {formError ? (
              <Box display="grid" gap="2">
                <FormErrorAlert message={formError} />
                {stockIssues.length > 0 ? (
                  <Box as="ul" color="text.body" fontSize="sm" m="0" pl="5">
                    {stockIssues.map((issue) => (
                      <li key={issue.productId}>{stockIssueText(issue)}</li>
                    ))}
                  </Box>
                ) : null}
                {ingredientIssues.length > 0 ? (
                  <Box as="ul" color="text.body" fontSize="sm" m="0" pl="5">
                    {ingredientIssues.map((issue) => (
                      <li key={issue.ingredientId}>{ingredientIssueText(issue)}</li>
                    ))}
                  </Box>
                ) : null}
              </Box>
            ) : null}

            <Section step={1} title="Địa chỉ giao hàng">
              <VStack align="stretch" gap="3" role="radiogroup" aria-label="Chọn địa chỉ giao hàng">
                {addresses.map((address) => (
                  <Box
                    as="label"
                    bg="background.main"
                    borderColor={addressId === address.id ? 'primary.main' : 'border.default'}
                    borderRadius="xl"
                    borderWidth="1px"
                    cursor="pointer"
                    display="flex"
                    gap="3"
                    key={address.id}
                    p="3"
                  >
                    <RadioInput {...register('addressId')} type="radio" value={address.id} />
                    <Box minW="0">
                      <HStack flexWrap="wrap" gap="2">
                        <Text color="text.heading" fontWeight="semibold">
                          {address.recipientName}
                        </Text>
                        <Text color="text.muted" fontSize="sm">
                          {address.recipientPhone}
                        </Text>
                        {address.isDefault ? (
                          <Badge
                            bg="primary.soft"
                            borderColor="primary.main"
                            borderRadius="full"
                            borderWidth="1px"
                            color="primary.onSoft"
                            px="2.5"
                          >
                            Mặc định
                          </Badge>
                        ) : null}
                      </HStack>
                      <Text color="text.body" fontSize="sm" mt="1">
                        {formatAddressLine(address)}
                      </Text>
                    </Box>
                  </Box>
                ))}

                <Box
                  as="label"
                  bg="background.main"
                  borderColor={isNewAddress ? 'primary.main' : 'border.default'}
                  borderRadius="xl"
                  borderWidth="1px"
                  cursor="pointer"
                  display="flex"
                  gap="3"
                  p="3"
                >
                  <RadioInput {...register('addressId')} type="radio" value={NEW_ADDRESS_VALUE} />
                  <Text color="text.heading" fontWeight="semibold">
                    Nhập địa chỉ mới
                  </Text>
                </Box>
              </VStack>

              {isNewAddress ? (
                <Box mt="5">
                  <AddressFieldsGroup idPrefix="checkout" />
                  <Checkbox.Root
                    checked={saveAddress}
                    mt="4"
                    onCheckedChange={(event) => setValue('saveAddress', event.checked === true)}
                  >
                    <Checkbox.HiddenInput />
                    <Checkbox.Control
                      borderColor="border.default"
                      color="primary.onSoft"
                      _checked={{ bg: 'primary.soft', borderColor: 'primary.main' }}
                    >
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Checkbox.Label color="text.body">Lưu địa chỉ này vào sổ địa chỉ</Checkbox.Label>
                  </Checkbox.Root>
                </Box>
              ) : null}
            </Section>

            <Section step={2} title="Ngày giao và ghi chú">
              <VStack align="stretch" gap="4">
                <Field.Root invalid={Boolean(errors.deliveryDate)} required>
                  <Field.Label color="text.body" fontWeight="semibold">
                    Ngày giao hàng <Field.RequiredIndicator />
                  </Field.Label>
                  <Input
                    {...register('deliveryDate')}
                    {...inputStyle}
                    aria-describedby="checkout-date-help"
                    id="checkout-date"
                    max={quote.maxDeliveryDate}
                    min={quote.minDeliveryDate}
                    type="date"
                  />
                  {errors.deliveryDate ? (
                    <Field.ErrorText color="primary.main">{errors.deliveryDate.message}</Field.ErrorText>
                  ) : null}
                  <Field.HelperText color="text.muted" id="checkout-date-help">
                    Giao từ ngày mai và tối đa 30 ngày kể từ hôm nay.
                  </Field.HelperText>
                </Field.Root>

                <Field.Root invalid={Boolean(errors.deliveryNote)}>
                  <Field.Label color="text.body" fontWeight="semibold">
                    Ghi chú cho người giao <Field.RequiredIndicator fallback="(không bắt buộc)" />
                  </Field.Label>
                  <Textarea {...register('deliveryNote')} {...inputStyle} id="checkout-note" rows={3} />
                  {errors.deliveryNote ? (
                    <Field.ErrorText color="primary.main">{errors.deliveryNote.message}</Field.ErrorText>
                  ) : null}
                </Field.Root>
              </VStack>
            </Section>

            <Section step={3} title="Thanh toán">
              <VStack align="stretch" aria-label="Chọn hình thức thanh toán" gap="3" role="radiogroup">
                {PAYMENT_CHOICES.map((choice) => (
                  <Box
                    as="label"
                    bg="background.main"
                    borderColor={paymentMethod === choice.value ? 'primary.main' : 'border.default'}
                    borderRadius="xl"
                    borderWidth="1px"
                    cursor="pointer"
                    display="flex"
                    gap="3"
                    key={choice.value}
                    p="3"
                  >
                    <RadioInput {...register('paymentMethod')} type="radio" value={choice.value} />
                    <Box minW="0">
                      <Text color="text.heading" fontWeight="semibold">
                        {paymentMethodLabels[choice.value]}
                      </Text>
                      <Text color="text.muted" fontSize="sm" mt="0.5">
                        {choice.hint}
                      </Text>
                    </Box>
                  </Box>
                ))}
              </VStack>

              <Field.Root disabled mt="4">
                <Field.Label color="text.body" fontWeight="semibold">
                  Mã giảm giá{' '}
                  <Badge
                    bg="accent.peach"
                    borderColor="accent.peach"
                    borderRadius="full"
                    borderWidth="1px"
                    color="accent.onPeach"
                    ml="1"
                    px="2"
                  >
                    Coming soon
                  </Badge>
                </Field.Label>
                <Input {...inputStyle} id="checkout-voucher" placeholder="Nhập mã giảm giá" />
              </Field.Root>
            </Section>
          </VStack>

          <Box
            as="aside"
            bg="surface.card"
            borderColor="border.default"
            borderRadius="2xl"
            borderWidth="1px"
            p="5"
            position={{ lg: 'sticky' }}
            top="6"
          >
            <Heading as="h2" color="text.heading" size="lg">
              Đơn hàng của bạn
            </Heading>

            <Box as="ul" display="grid" gap="3" listStyleType="none" m="0" mt="4" p="0">
              {quote.cart.items.map((item) => (
                <Box as="li" display="grid" gap="3" gridTemplateColumns="3.5rem 1fr auto" key={item.productId}>
                  <Box aspectRatio="1 / 1" borderRadius="lg" overflow="hidden">
                    {item.image ? (
                      <img
                        alt={item.image.altText ?? item.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        src={item.image.secureUrl}
                      />
                    ) : (
                      <ProductImagePlaceholder />
                    )}
                  </Box>
                  <Box minW="0">
                    <Text color="text.heading" fontSize="sm" fontWeight="medium" lineClamp="2">
                      {item.name}
                    </Text>
                    <Text color="text.muted" fontSize="xs">
                      Số lượng: {item.quantity}
                    </Text>
                  </Box>
                  <Text color="text.body" fontSize="sm">
                    {formatVnd(item.lineTotal)}
                  </Text>
                </Box>
              ))}
            </Box>

            <Box borderColor="border.default" borderTopWidth="1px" mt="4" pt="4">
              <HStack justify="space-between">
                <Text color="text.body">Tạm tính</Text>
                <Text color="text.heading">{formatVnd(quote.subtotal)}</Text>
              </HStack>
              <HStack justify="space-between" mt="2">
                <Text color="text.body">Phí vận chuyển</Text>
                <Text color="text.heading">{shippingIsFree ? 'Miễn phí' : formatVnd(quote.shippingFee)}</Text>
              </HStack>
              {freeShippingGap !== null ? (
                <Text color="text.muted" fontSize="xs" mt="1">
                  Mua thêm {formatVnd(String(freeShippingGap))} để được miễn phí vận chuyển.
                </Text>
              ) : null}
              <HStack justify="space-between" mt="4">
                <Text color="text.heading" fontWeight="semibold">
                  Tổng cộng
                </Text>
                <Text color="primary.main" fontSize="lg" fontWeight="semibold">
                  {formatVnd(quote.totalAmount)}
                </Text>
              </HStack>
            </Box>

            {blocked ? (
              <Text color="text.heading" fontSize="sm" fontWeight="medium" mt="4" role="alert">
                {blockedNotice ?? (
                  <>
                    Giỏ hàng có sản phẩm cần điều chỉnh trước khi đặt hàng.{' '}
                    <Link className="text-primary-main underline" to="/cart">
                      Quay lại giỏ hàng
                    </Link>
                  </>
                )}
              </Text>
            ) : null}

            <PrimaryButton
              disabled={blocked}
              loading={isSubmitting}
              loadingText={payOnline ? 'Đang chuyển tới VNPay…' : 'Đang đặt hàng…'}
              mt="5"
              size="lg"
              type="submit"
              w="full"
            >
              {payOnline ? 'Đặt hàng và thanh toán' : 'Đặt hàng'}
            </PrimaryButton>
            <Text color="text.muted" fontSize="xs" mt="2" textAlign="center">
              {payOnline
                ? 'Bạn sẽ được chuyển sang cổng VNPay và có 15 phút để thanh toán, quá hạn đơn tự huỷ. Giá và tồn kho được kiểm tra lại khi đặt.'
                : 'Bạn thanh toán khi nhận hàng. Giá và tồn kho được kiểm tra lại khi đặt.'}
            </Text>
          </Box>
        </Box>
      </form>
    </FormProvider>
  )
}
