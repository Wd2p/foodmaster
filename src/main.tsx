import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Spinner } from "@/components/Spinner";
import { captureTracking } from "@/lib/tracking";
import Home from "@/pages/Home";
import "./styles.css";

const MenuPage = lazy(() => import("@/pages/cliente/MenuPage"));
const OrderStatusPage = lazy(() => import("@/pages/cliente/OrderStatusPage"));
const LoginPage = lazy(() => import("@/pages/admin/LoginPage"));
const AdminLayout = lazy(() => import("@/pages/admin/AdminLayout"));
const DashboardPage = lazy(() => import("@/pages/admin/DashboardPage"));
const OrdersPage = lazy(() => import("@/pages/admin/OrdersPage"));
const MenuAdminPage = lazy(() => import("@/pages/admin/MenuAdminPage"));
const DeliveryPage = lazy(() => import("@/pages/admin/DeliveryPage"));
const TeamPage = lazy(() => import("@/pages/admin/TeamPage"));
const PrintersPage = lazy(() => import("@/pages/admin/PrintersPage"));
const SettingsPage = lazy(() => import("@/pages/admin/SettingsPage"));
const TablesPage = lazy(() => import("@/pages/admin/TablesPage"));

captureTracking();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/m/:qr" element={<MenuPage />} />
          <Route path="/pedido/:token" element={<OrderStatusPage />} />
          <Route path="/admin/login" element={<LoginPage />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="pedidos" replace />} />
            <Route path="painel" element={<DashboardPage />} />
            <Route path="mesas" element={<TablesPage />} />
            <Route path="pedidos" element={<OrdersPage />} />
            <Route path="cardapio" element={<MenuAdminPage />} />
            <Route path="delivery" element={<DeliveryPage />} />
            <Route path="equipe" element={<TeamPage />} />
            <Route path="impressoras" element={<PrintersPage />} />
            <Route path="configuracoes" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
