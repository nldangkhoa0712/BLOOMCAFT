import { Navigate, createBrowserRouter } from 'react-router-dom'

import { AdminBannersPage } from '@/features/admin/pages/AdminBannersPage'
import { AdminCategoriesPage } from '@/features/admin/pages/AdminCategoriesPage'
import { AdminAiDesignerPage } from '@/features/admin/pages/AdminComingSoonPages'
import { AdminFloristsPage } from '@/features/fulfillment/pages/AdminFloristsPage'
import { AdminJourneyDetailPage } from '@/features/fulfillment/pages/AdminJourneyDetailPage'
import { AdminJourneysPage } from '@/features/fulfillment/pages/AdminJourneysPage'
import { AdminQualityPage } from '@/features/fulfillment/pages/AdminQualityPage'
import { FloristJourneyPage, FloristTasksPage } from '@/features/fulfillment/pages/FloristPages'
import { AdminIngredientDetailPage } from '@/features/admin/pages/AdminIngredientDetailPage'
import { AdminIngredientsPage } from '@/features/admin/pages/AdminIngredientsPage'
import { AdminOrderDetailPage } from '@/features/admin/pages/AdminOrderDetailPage'
import { AdminOrdersPage } from '@/features/admin/pages/AdminOrdersPage'
import { AdminLayout } from '@/features/admin/layouts/AdminLayout'
import { AdminProductFormPage } from '@/features/admin/pages/AdminProductFormPage'
import { AdminProductsPage } from '@/features/admin/pages/AdminProductsPage'
import { AdminRecipeFormPage } from '@/features/admin/pages/AdminRecipeFormPage'
import { AdminRecipesPage } from '@/features/admin/pages/AdminRecipesPage'
import { AdminStockDetailPage } from '@/features/admin/pages/AdminStockDetailPage'
import { AdminStockPage } from '@/features/admin/pages/AdminStockPage'
import { AdminUserDetailPage } from '@/features/admin/pages/AdminUserDetailPage'
import { AdminUsersPage } from '@/features/admin/pages/AdminUsersPage'
import { CartPage } from '@/features/cart/pages/CartPage'
import { ProductDetailPage } from '@/features/catalog/pages/ProductDetailPage'
import { DesignDetailPage } from '@/features/designer/pages/DesignDetailPage'
import { DesignerPage } from '@/features/designer/pages/DesignerPage'
import { DesignHistoryPage } from '@/features/designer/pages/DesignHistoryPage'
import { ProductListPage } from '@/features/catalog/pages/ProductListPage'
import { NotFoundPage } from '@/features/errors/pages/NotFoundPage'
import { CheckoutPage } from '@/features/orders/pages/CheckoutPage'
import { DesignCheckoutPage } from '@/features/orders/pages/DesignCheckoutPage'
import { OrderDetailPage } from '@/features/orders/pages/OrderDetailPage'
import { OrdersPage } from '@/features/orders/pages/OrdersPage'
import { VnpayReturnPage } from '@/features/orders/pages/VnpayReturnPage'
import { HomePage } from '@/features/home/pages/HomePage'
import { ForgotPasswordPage } from '@/features/identity/pages/ForgotPasswordPage'
import { LoginPage } from '@/features/identity/pages/LoginPage'
import { ProfilePage } from '@/features/identity/pages/ProfilePage'
import { RegisterPage } from '@/features/identity/pages/RegisterPage'
import { GuestRoute } from '@/features/identity/routes/GuestRoute'
import { ProtectedRoute } from '@/features/identity/routes/ProtectedRoute'
import { AppLayout } from '@/shared/layouts/AppLayout'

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
