export interface InsufficientStockItem {
  product_id: number;
  sku: string;
  name: string;
  requested: number;
  available: number;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details: unknown;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Category {
  id: number;
  name: string;
  created_at: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  category_id: number;
  category_name: string;
  price: string;
  low_stock_threshold: number;
  quantity_on_hand: number;
  is_low_stock: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  page: number;
  page_size: number;
}

export interface StockAdjustmentResponse {
  product_id: number;
  quantity_on_hand: number;
  is_low_stock: boolean;
  updated_at: string;
}

export type OrderStatus = "pending" | "completed" | "cancelled";

export interface OrderItem {
  id: number;
  product_id: number;
  product_sku: string;
  product_name: string;
  quantity: number;
  unit_price: string;
  line_total: string;
}

export interface Order {
  id: number;
  order_number: string;
  customer_name: string;
  customer_contact: string | null;
  status: OrderStatus;
  total_amount: string;
  created_by: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
  items: OrderItem[];
}

export interface OrderSummary {
  id: number;
  order_number: string;
  customer_name: string;
  customer_contact: string | null;
  status: OrderStatus;
  total_amount: string;
  item_count: number;
  created_at: string;
}

export interface OrderListResponse {
  items: OrderSummary[];
  total: number;
  page: number;
  page_size: number;
}

export interface LowStockProduct {
  id: number;
  sku: string;
  name: string;
  category_name: string;
  quantity_on_hand: number;
  low_stock_threshold: number;
}

export interface RecentOrder {
  id: number;
  order_number: string;
  customer_name: string;
  status: OrderStatus;
  total_amount: string;
  created_at: string;
}

export interface DashboardSummary {
  active_products_count: number;
  total_stock_units: number;
  pending_orders_count: number;
  completed_orders_count: number;
  low_stock_count: number;
  total_sales_amount: string;
  low_stock_products: LowStockProduct[];
  recent_orders: RecentOrder[];
}
