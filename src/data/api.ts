import type {
  AssistantReply, CartLine, Category, ChannelDay, ChatMessage, DiningTable, ExternalSale, MyRestaurant,
  OrderStatus, OrderStatusView, PlacedOrder, Printer, Product, StaffMember, StaffOrder, TableMenu, TableTab,
  TopProduct, Tracking, WaiterCommission, RestaurantSettings, TablesOverview,
} from "./types";

/** Contrato único de dados. Há duas implementações: Supabase (produção) e Demo (navegador). */
export interface Api {
  mode: "supabase" | "demo";

  // ----- cliente (sem login) -----
  getTableMenu(qrToken: string): Promise<TableMenu>;
  placeOrder(qrToken: string, items: CartLine[], customerName: string | null, notes: string | null, tracking: Tracking): Promise<PlacedOrder>;
  getOrderStatus(publicToken: string): Promise<OrderStatusView | null>;
  subscribeOrder(publicToken: string, onChange: () => void): () => void;
  getTableTab(qrToken: string): Promise<TableTab>;
  askAssistant(qrToken: string, messages: ChatMessage[], cart: CartLine[]): Promise<AssistantReply>;
  sendConversion(publicToken: string): Promise<void>;

  // ----- equipe -----
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  currentUserEmail(): Promise<string | null>;
  myRestaurants(): Promise<MyRestaurant[]>;

  getSettings(restaurantId: string): Promise<RestaurantSettings>;
  saveSettings(restaurantId: string, s: Partial<RestaurantSettings>): Promise<void>;
  setMetaCapiToken(restaurantId: string, token: string, testCode?: string): Promise<void>;

  tablesOverview(restaurantId: string): Promise<TablesOverview>;
  setTabInfo(tabId: string, notes: string | null, people: number | null): Promise<void>;
  closeTab(tabId: string, paymentNote: string | null): Promise<void>;

  listOrders(restaurantId: string, sinceIso: string): Promise<StaffOrder[]>;
  subscribeOrders(restaurantId: string, onChange: () => void): () => void;
  setOrderStatus(orderId: string, status: OrderStatus, reason?: string): Promise<void>;
  reprintOrder(orderId: string): Promise<void>;

  listCategories(restaurantId: string): Promise<Category[]>;
  saveCategory(restaurantId: string, c: Partial<Category> & { name: string }): Promise<void>;
  deleteCategory(id: string): Promise<void>;
  listProducts(restaurantId: string): Promise<Product[]>;
  saveProduct(restaurantId: string, p: Partial<Product> & { name: string; category_id: string; price_cents: number }): Promise<void>;
  deleteProduct(id: string): Promise<void>;
  uploadMedia(restaurantId: string, file: File): Promise<string>;

  listStaff(restaurantId: string): Promise<StaffMember[]>;
  saveStaff(restaurantId: string, s: Partial<StaffMember> & { name: string }): Promise<void>;
  listTables(restaurantId: string): Promise<DiningTable[]>;
  saveTable(restaurantId: string, t: Partial<DiningTable> & { label: string }): Promise<void>;

  listExternalSales(restaurantId: string, from: string, to: string): Promise<ExternalSale[]>;
  saveExternalSale(restaurantId: string, s: Omit<ExternalSale, "id">): Promise<void>;
  deleteExternalSale(id: string): Promise<void>;

  listPrinters(restaurantId: string): Promise<Printer[]>;
  savePrinter(restaurantId: string, p: Partial<Printer> & { name: string; sector: Printer["sector"] }): Promise<void>;
  createPrintAgent(restaurantId: string, name: string): Promise<string>;

  reportDailyChannels(restaurantId: string, from: string, to: string): Promise<ChannelDay[]>;
  reportWaiterCommission(restaurantId: string, from: string, to: string): Promise<WaiterCommission[]>;
  reportTopProducts(restaurantId: string, from: string, to: string): Promise<TopProduct[]>;
}

/** Converte erros técnicos do servidor em mensagens para o cliente final. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes("MESA_INVALIDA")) return "Este QR Code não é válido. Peça ajuda ao garçom.";
  if (msg.includes("PRODUTO_INDISPONIVEL")) return "Um item acabou de esgotar. Revise seu pedido.";
  if (msg.includes("LIMITE_DE_PEDIDOS")) return "Muitos pedidos seguidos nesta mesa. Chame o garçom.";
  if (msg.includes("RESTAURANTE_INATIVO")) return "Cardápio indisponível no momento.";
  if (msg.includes("SEM_PERMISSAO")) return "Você não tem permissão para esta ação.";
  if (msg.includes("TRANSICAO_INVALIDA")) return "Esse status não pode ser aplicado agora.";
  if (msg.includes("Invalid login")) return "E-mail ou senha incorretos.";
  return "Algo deu errado. Tente novamente.";
}
