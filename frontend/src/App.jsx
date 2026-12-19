import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import RequireRole from './components/RequireRole.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import HomePage from './pages/HomePage.jsx';
import ProductsPage from './pages/ProductsPage.jsx';
import ProductFormPage from './pages/ProductFormPage.jsx';
import ProductDetailPage from './pages/ProductDetailPage.jsx';
import CategoriesPage from './pages/CategoriesPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import PosPage from './pages/PosPage.jsx';
import SalesPage from './pages/SalesPage.jsx';
import SaleDetailPage from './pages/SaleDetailPage.jsx';
import ReceiptPage from './pages/ReceiptPage.jsx';
import CustomerCreditPage from './pages/CustomerCreditPage.jsx';
import CustomerDetailPage from './pages/CustomerDetailPage.jsx';
import SuppliersPage from './pages/SuppliersPage.jsx';
import SupplierDetailPage from './pages/SupplierDetailPage.jsx';
import PurchasesPage from './pages/PurchasesPage.jsx';
import PurchaseFormPage from './pages/PurchaseFormPage.jsx';
import PurchaseEditPage from './pages/PurchaseEditPage.jsx';
import PurchaseDetailPage from './pages/PurchaseDetailPage.jsx';
import InventoryPage from './pages/InventoryPage.jsx';
import ExpensesPage from './pages/ExpensesPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

const InventoryRoles = ({ children }) => (
  <RequireRole roles={['admin', 'stock_clerk']}>{children}</RequireRole>
);

function App() {
  return (
    <ThemeProvider>
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<HomePage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route
            path="/products/new"
            element={
              <RequireRole roles={['admin']}>
                <ProductFormPage />
              </RequireRole>
            }
          />
          <Route path="/products/:id" element={<ProductDetailPage />} />
          <Route
            path="/products/:id/edit"
            element={
              <RequireRole roles={['admin']}>
                <ProductFormPage />
              </RequireRole>
            }
          />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route
            path="/users"
            element={
              <RequireRole roles={['admin']}>
                <UsersPage />
              </RequireRole>
            }
          />
          <Route
            path="/pos"
            element={
              <RequireRole roles={['admin', 'cashier']}>
                <PosPage />
              </RequireRole>
            }
          />
          <Route
            path="/sales"
            element={
              <RequireRole roles={['admin', 'cashier']}>
                <SalesPage />
              </RequireRole>
            }
          />
          <Route
            path="/sales/:id"
            element={
              <RequireRole roles={['admin', 'cashier']}>
                <SaleDetailPage />
              </RequireRole>
            }
          />
          <Route
            path="/sales/:id/receipt"
            element={
              <RequireRole roles={['admin', 'cashier']}>
                <ReceiptPage />
              </RequireRole>
            }
          />
          <Route
            path="/customer-credit"
            element={
              <RequireRole roles={['admin', 'cashier']}>
                <CustomerCreditPage />
              </RequireRole>
            }
          />
          <Route
            path="/customer-credit/:id"
            element={
              <RequireRole roles={['admin', 'cashier']}>
                <CustomerDetailPage />
              </RequireRole>
            }
          />

          <Route
            path="/suppliers"
            element={
              <InventoryRoles>
                <SuppliersPage />
              </InventoryRoles>
            }
          />
          <Route
            path="/suppliers/:id"
            element={
              <InventoryRoles>
                <SupplierDetailPage />
              </InventoryRoles>
            }
          />
          <Route
            path="/purchases"
            element={
              <InventoryRoles>
                <PurchasesPage />
              </InventoryRoles>
            }
          />
          <Route
            path="/purchases/new"
            element={
              <InventoryRoles>
                <PurchaseFormPage />
              </InventoryRoles>
            }
          />
          <Route
            path="/purchases/:id/edit"
            element={
              <InventoryRoles>
                <PurchaseEditPage />
              </InventoryRoles>
            }
          />
          <Route
            path="/purchases/:id"
            element={
              <InventoryRoles>
                <PurchaseDetailPage />
              </InventoryRoles>
            }
          />
          <Route
            path="/inventory"
            element={
              <InventoryRoles>
                <InventoryPage />
              </InventoryRoles>
            }
          />
          <Route
            path="/expenses"
            element={
              <RequireRole roles={['admin']}>
                <ExpensesPage />
              </RequireRole>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireRole roles={['admin']}>
                <SettingsPage />
              </RequireRole>
            }
          />
          <Route
            path="/history"
            element={
              <RequireRole roles={['admin']}>
                <HistoryPage />
              </RequireRole>
            }
          />
          <Route path="/reports" element={<ReportsPage />} />

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
