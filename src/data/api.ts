import type {
  AssistantReply, CartLine, Category, ChannelDay, ChatMessage, DiningTable, ExternalSale, MyRestaurant,
  OrderStatus, OrderStatusView, PlacedOrder, Printer, Product, StaffMember, StaffOrder, TableMenu, TableTab,
  TopProduct, Tracking, WaiterCommission, RestaurantSettings, TablesOverview,
  Member, ConnectorStatus, Role,
  Courier, CourierPosition, CourierSession, DeliveriesOverview, DeliveryInput, DeliveryStatus, DeliveryTracking,
} from "./types";

export interface LeadInput {
  name: string; whatsapp: string; email?: string; restaurant: string; city?: string; segment?: string; monthly_orders?: string;
  consent: boolean; utm?: Record<string, string>;
}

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
  submitLead(lead: LeadInput): Promise<void>;
  getDeliveryTracking(publicToken: string): Promise<DeliveryTracking | null>;

  // ----- app do entregador (sem login, por link) -----
  // App do entregador (login próprio; o entregador não é membro do restaurante)
  courierMe(): Promise<CourierSession | null>;
  courierSetShift(on: boolean): Promise<void>;
  courierPing(pos: CourierPosition): Promise<boolean>;
  courierRespond(deliveryId: string, accept: boolean, reason?: string): Promise<void>;
  courierPickup(deliveryId: string): Promise<void>;
  /** true = concluída; false = código errado */
  courierDeliver(deliveryId: string, code: string): Promise<boolean>;

  // ----- equipe -----
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  currentUserEmail(): Promise<string | null>;
  myRestaurants(): Promise<MyRestaurant[]>;

  getSettings(restaurantId: string): Promise<RestaurantSettings>;
  saveSettings(restaurantId: string, s: Partial<RestaurantSettings>): Promise<void>;
  setMetaCapiToken(restaurantId: string, token: string, testCode?: string): Promise<void>;
  connectorStatus(restaurantId: string): Promise<ConnectorStatus>;
  disconnectMeta(restaurantId: string): Promise<void>;
  listMembers(restaurantId: string): Promise<Member[]>;
  inviteMember(restaurantId: string, email: string, role: Role): Promise<{ invited: boolean }>;
  setMemberRole(restaurantId: string, userId: string, role: Role): Promise<void>;
  removeMember(restaurantId: string, userId: string): Promise<void>;

  tablesOverview(restaurantId: string): Promise<TablesOverview>;
  setTabInfo(tabId: string, notes: string | null, people: number | null): Promise<void>;
  closeTab(tabId: string, paymentNote: string | null): Promise<void>;

  deliveriesOverview(restaurantId: string): Promise<DeliveriesOverview>;
  subscribeDeliveries(restaurantId: string, onChange: () => void): () => void;
  saveDelivery(restaurantId: string, d: DeliveryInput): Promise<string>;
  assignDelivery(deliveryId: string, courierId: string | null): Promise<void>;
  setDeliveryStatus(deliveryId: string, status: DeliveryStatus): Promise<void>;
  saveCourier(restaurantId: string, c: Partial<Courier> & { name: string }): Promise<void>;
  inviteCourier(restaurantId: string, courierId: string, email: string): Promise<{ invited: boolean }>;
  unlinkCourierLogin(courierId: string): Promise<void>;

  /** Garçom lança pedido na mesa (mesma comanda/cozinha do cliente; atribuído ao garçom logado). */
  staffPlaceOrder(tableId: string, items: CartLine[], notes: string | null): Promise<PlacedOrder>;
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
  if (msg.includes("WHATSAPP_INVALIDO")) return "Confira o WhatsApp com DDD.";
  if (msg.includes("SEM_CONSENTIMENTO")) return "Marque a autorização de contato para continuar.";
  if (msg.includes("SO_DONO")) return "Só o dono pode dar ou tirar acesso de dono.";
  if (msg.includes("ULTIMO_DONO")) return "O restaurante precisa de pelo menos um dono.";
  if (msg.includes("NAO_ALTERA_PROPRIO_ACESSO")) return "Você não pode alterar o seu próprio acesso.";
  if (msg.includes("CONVITE_FALHOU")) return "Não foi possível enviar o convite. Confira o e-mail.";
  if (msg.includes("NAO_E_ENTREGADOR")) return "Este login não está cadastrado como entregador. Fale com o restaurante.";
  if (msg.includes("CODIGO_ERRADO")) return "Código de confirmação incorreto.";
  if (msg.includes("ACEITE_PENDENTE")) return "Aceite a entrega antes de sair.";
  if (msg.includes("CODIGO_BLOQUEADO")) return "Muitas tentativas com código errado. Peça ao restaurante para concluir a entrega.";
  if (msg.includes("EMAIL_JA_USADO")) return "Este e-mail já é usado por outro entregador.";
  if (msg.includes("ENTREGA_JA_SAIU")) return "Essa entrega já saiu; não dá para trocar o entregador.";
  if (msg.includes("ENTREGA_NAO_EDITAVEL")) return "Essa entrega já saiu e não pode ser editada.";
  if (msg.includes("DADOS_INVALIDOS")) return "Preencha nome e endereço.";
  if (/rate limit|too many/i.test(msg)) return "Muitas tentativas seguidas. Aguarde alguns minutos.";
  if (/email not confirmed/i.test(msg)) return "Confirme seu e-mail pelo link do convite antes de entrar.";
  if (/failed to fetch|network/i.test(msg)) return "Sem conexão. Verifique a internet e tente de novo.";
  if (/password should be|weak/i.test(msg)) return "Senha fraca. Use pelo menos 8 caracteres.";
  if (msg.includes("Invalid login")) return "E-mail ou senha incorretos.";
  return "Algo deu errado. Tente novamente.";
}
