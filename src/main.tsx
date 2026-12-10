import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Spinner } from "@/components/Spinner";
import { captureTracking } from "@/lib/tracking";
import Home from "@/pages/Home";
import "./styles.css";

const SalesPage = lazy(() => import("@/pages/SalesPage"));
const MenuPage = lazy(() => import("@/pages/cliente/MenuPage"));
const OrderStatusPage = lazy(() => import("@/pages/cliente/OrderStatusPage"));
const LoginPage = lazy(() => import("@/pages/admin/LoginPage"));
const NewPasswordPage = lazy(() => import("@/pages/admin/NewPasswordPage"));
const AdminLayout = lazy(() => import("@/pages/admin/AdminLayout"));
const DashboardPage = lazy(() => import("@/pages/admin/DashboardPage"));
const OrdersPage = lazy(() => import("@/pages/admin/OrdersPage"));
const MenuAdminPage = lazy(() => import("@/pages/admin/MenuAdminPage"));
const DeliveryPage = lazy(() => import("@/pages/admin/DeliveryPage"));
const SettingsPage = lazy(() => import("@/pages/admin/SettingsPage"));
const TablesPage = lazy(() => import("@/pages/admin/TablesPage"));
const KitchenPage = lazy(() => import("@/pages/cozinha/KitchenPage"));
const WaiterPage = lazy(() => import("@/pages/garcom/WaiterPage"));
const DeliveriesPage = lazy(() => import("@/pages/admin/DeliveriesPage"));
const CourierApp = lazy(() => import("@/pages/entregador/CourierApp"));
const TrackingPage = lazy(() => import("@/pages/cliente/TrackingPage"));

captureTracking();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<SalesPage />} />
          <Route path="/inicio" element={<Home />} />
          <Route path="/m/:qr" element={<MenuPage />} />
          <Route path="/pedido/:token" element={<OrderStatusPage />} />
          <Route path="/cozinha" element={<KitchenPage />} />
          <Route path="/garcom" element={<WaiterPage />} />
          <Route path="/entregador" element={<CourierApp />} />
          <Route path="/entregador/:token" element={<Navigate to="/entregador" replace />} />
          <Route path="/entrega/:token" element={<TrackingPage />} />
          <Route path="/admin/login" element={<LoginPage />} />
          <Route path="/admin/nova-senha" element={<NewPasswordPage />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="pedidos" replace />} />
            <Route path="painel" element={<DashboardPage />} />
            <Route path="mesas" element={<TablesPage />} />
            <Route path="entregas" element={<DeliveriesPage />} />
            <Route path="pedidos" element={<OrdersPage />} />
            <Route path="cardapio" element={<MenuAdminPage />} />
            <Route path="delivery" element={<DeliveryPage />} />
            <Route path="equipe" element={<Navigate to="/admin/configuracoes?aba=equipe" replace />} />
            <Route path="impressoras" element={<Navigate to="/admin/configuracoes?aba=impressoras" replace />} />
            <Route path="configuracoes" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
