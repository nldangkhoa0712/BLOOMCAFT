import { Navigate, createBrowserRouter } from 'react-router-dom'

import { AdminLayout } from '@/features/admin/layouts/AdminLayout'
import { NotFoundPage } from '@/features/errors/pages/NotFoundPage'
import { HomePage } from '@/features/home/pages/HomePage'
import { ForgotPasswordPage } from '@/features/identity/pages/ForgotPasswordPage'
import { LoginPage } from '@/features/identity/pages/LoginPage'
import { RegisterPage } from '@/features/identity/pages/RegisterPage'
import { GuestRoute } from '@/features/identity/routes/GuestRoute'
import { ProtectedRoute } from '@/features/identity/routes/ProtectedRoute'
import { AppLayout } from '@/shared/layouts/AppLayout'
import { lazyNamed } from '@/shared/lib/lazyNamed'

const AdminBannersPage = lazyNamed(() => import('@/features/admin/pages/AdminBannersPage'), 'AdminBannersPage')
const AdminCategoriesPage = lazyNamed(() => import('@/features/admin/pages/AdminCategoriesPage'), 'AdminCategoriesPage')
const AdminAiDesignerPage = lazyNamed(() => import('@/features/admin/pages/AdminComingSoonPages'), 'AdminAiDesignerPage')
const AdminFloristsPage = lazyNamed(() => import('@/features/fulfillment/pages/AdminFloristsPage'), 'AdminFloristsPage')
const AdminJourneyDetailPage = lazyNamed(() => import('@/features/fulfillment/pages/AdminJourneyDetailPage'), 'AdminJourneyDetailPage')
const AdminJourneysPage = lazyNamed(() => import('@/features/fulfillment/pages/AdminJourneysPage'), 'AdminJourneysPage')
const AdminQualityPage = lazyNamed(() => import('@/features/fulfillment/pages/AdminQualityPage'), 'AdminQualityPage')
const FloristJourneyPage = lazyNamed(() => import('@/features/fulfillment/pages/FloristPages'), 'FloristJourneyPage')
const FloristTasksPage = lazyNamed(() => import('@/features/fulfillment/pages/FloristPages'), 'FloristTasksPage')
const AdminIngredientDetailPage = lazyNamed(() => import('@/features/admin/pages/AdminIngredientDetailPage'), 'AdminIngredientDetailPage')
const AdminIngredientsPage = lazyNamed(() => import('@/features/admin/pages/AdminIngredientsPage'), 'AdminIngredientsPage')
const AdminOrderDetailPage = lazyNamed(() => import('@/features/admin/pages/AdminOrderDetailPage'), 'AdminOrderDetailPage')
const AdminOrdersPage = lazyNamed(() => import('@/features/admin/pages/AdminOrdersPage'), 'AdminOrdersPage')
const AdminProductFormPage = lazyNamed(() => import('@/features/admin/pages/AdminProductFormPage'), 'AdminProductFormPage')
const AdminProductsPage = lazyNamed(() => import('@/features/admin/pages/AdminProductsPage'), 'AdminProductsPage')
const AdminRecipeFormPage = lazyNamed(() => import('@/features/admin/pages/AdminRecipeFormPage'), 'AdminRecipeFormPage')
const AdminRecipesPage = lazyNamed(() => import('@/features/admin/pages/AdminRecipesPage'), 'AdminRecipesPage')
const AdminStockDetailPage = lazyNamed(() => import('@/features/admin/pages/AdminStockDetailPage'), 'AdminStockDetailPage')
const AdminStockPage = lazyNamed(() => import('@/features/admin/pages/AdminStockPage'), 'AdminStockPage')
const AdminUserDetailPage = lazyNamed(() => import('@/features/admin/pages/AdminUserDetailPage'), 'AdminUserDetailPage')
const AdminUsersPage = lazyNamed(() => import('@/features/admin/pages/AdminUsersPage'), 'AdminUsersPage')
const CartPage = lazyNamed(() => import('@/features/cart/pages/CartPage'), 'CartPage')
const ProductDetailPage = lazyNamed(() => import('@/features/catalog/pages/ProductDetailPage'), 'ProductDetailPage')
const DesignDetailPage = lazyNamed(() => import('@/features/designer/pages/DesignDetailPage'), 'DesignDetailPage')
const DesignerPage = lazyNamed(() => import('@/features/designer/pages/DesignerPage'), 'DesignerPage')
const DesignHistoryPage = lazyNamed(() => import('@/features/designer/pages/DesignHistoryPage'), 'DesignHistoryPage')
const ProductListPage = lazyNamed(() => import('@/features/catalog/pages/ProductListPage'), 'ProductListPage')
const CheckoutPage = lazyNamed(() => import('@/features/orders/pages/CheckoutPage'), 'CheckoutPage')
const DesignCheckoutPage = lazyNamed(() => import('@/features/orders/pages/DesignCheckoutPage'), 'DesignCheckoutPage')
const OrderDetailPage = lazyNamed(() => import('@/features/orders/pages/OrderDetailPage'), 'OrderDetailPage')
const OrdersPage = lazyNamed(() => import('@/features/orders/pages/OrdersPage'), 'OrdersPage')
const VnpayReturnPage = lazyNamed(() => import('@/features/orders/pages/VnpayReturnPage'), 'VnpayReturnPage')
const ProfilePage = lazyNamed(() => import('@/features/identity/pages/ProfilePage'), 'ProfilePage')

export const router = createBrowserRouter([
  {
    element: <GuestRoute />,
    children: [
      {
        path: '/login',
        element: <LoginPage />,
      },
      {
        path: '/register',
        element: <RegisterPage />,
      },
      {
        path: '/forgot-password',
        element: <ForgotPasswordPage />,
      },
    ],
  },
  {
    element: <ProtectedRoute allowedRoles={['ADMIN']} />,
    path: '/admin',
    children: [
      {
        element: <AdminLayout />,
        children: [
          { index: true, element: <Navigate replace to="products" /> },
          { path: 'products', element: <AdminProductsPage /> },
          { path: 'products/new', element: <AdminProductFormPage /> },
          { path: 'products/:id/edit', element: <AdminProductFormPage /> },
          { path: 'categories', element: <AdminCategoriesPage /> },
          { path: 'banners', element: <AdminBannersPage /> },
          { path: 'inventory', element: <AdminStockPage /> },
          { path: 'inventory/:productId', element: <AdminStockDetailPage /> },
          { path: 'ingredients', element: <AdminIngredientsPage /> },
          { path: 'ingredients/:ingredientId', element: <AdminIngredientDetailPage /> },
          { path: 'recipes', element: <AdminRecipesPage /> },
          { path: 'recipes/new', element: <AdminRecipeFormPage /> },
          { path: 'recipes/:recipeId', element: <AdminRecipeFormPage /> },
          { path: 'florists', element: <AdminFloristsPage /> },
          { path: 'journeys', element: <AdminJourneysPage /> },
          { path: 'journeys/:journeyId', element: <AdminJourneyDetailPage /> },
          { path: 'quality', element: <AdminQualityPage /> },
          { path: 'ai-designer', element: <AdminAiDesignerPage /> },
          { path: 'users', element: <AdminUsersPage /> },
          { path: 'users/:userId', element: <AdminUserDetailPage /> },
          { path: 'orders', element: <AdminOrdersPage /> },
          { path: 'orders/:orderId', element: <AdminOrderDetailPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
  {
    path: '/',
    element: <AppLayout />,
    children: [
      {
        element: <ProtectedRoute allowedRoles={['FLORIST']} />,
        children: [
          { path: 'florist', element: <FloristTasksPage /> },
          { path: 'florist/journeys/:journeyId', element: <FloristJourneyPage /> },
        ],
      },
      {
        index: true,
        element: <HomePage />,
      },
      {
        path: 'products',
        element: <ProductListPage />,
      },
      {
        path: 'products/:slug',
        element: <ProductDetailPage />,
      },
      {
        element: <ProtectedRoute />,
        children: [
          {
            path: 'account/profile',
            element: <ProfilePage />,
          },
          {
            path: 'account/orders',
            element: <OrdersPage />,
          },
          {
            path: 'account/orders/:orderId',
            element: <OrderDetailPage />,
          },
          {
            path: 'designer',
            element: <DesignerPage />,
          },
          {
            path: 'designer/history',
            element: <DesignHistoryPage />,
          },
          {
            path: 'designer/:designId',
            element: <DesignDetailPage />,
          },
          {
            path: 'designer/:designId/order/:versionId',
            element: <DesignCheckoutPage />,
          },
          {
            path: 'cart',
            element: <CartPage />,
          },
          {
            path: 'checkout',
            element: <CheckoutPage />,
          },
          {
            path: 'payment/vnpay-return',
            element: <VnpayReturnPage />,
          },
        ],
      },
      {
        path: '*',
        element: <NotFoundPage />,
      },
    ],
  },
])
