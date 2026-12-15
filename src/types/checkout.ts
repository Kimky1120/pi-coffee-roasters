import type { GrindOption, ProductWeight } from "@/data/shop";
import type { ShippingRules } from "@/lib/checkout/shipping";

export type CheckoutCartItem = {
  productSlug: string;
  weight: ProductWeight;
  grind: GrindOption;
  quantity: number;
};

export type CheckoutQuoteItem = CheckoutCartItem & {
  productName: string;
  unitPrice: number;
  lineTotal: number;
};

export type CheckoutQuote = {
  items: CheckoutQuoteItem[];
  itemQuantity: number;
  subtotal: number;
  /** 기본 배송비 (무료배송 기준 충족 시 0) */
  baseShippingFee: number;
  /** 제주·도서산간 추가 배송비 */
  remoteAreaFee: number;
  /** baseShippingFee + remoteAreaFee */
  shippingFee: number;
  totalAmount: number;
};

export type CheckoutCustomer = {
  ordererName: string;
  ordererEmail: string;
  ordererPhone: string;
  recipientName: string;
  recipientPhone: string;
  postalCode: string;
  addressLine1: string;
  addressLine2: string;
  deliveryMemo: string;
};

export type CheckoutQuoteResponse = {
  checkoutReady: boolean;
  authenticated: boolean;
  allowGuestCheckout: boolean;
  allowDeliveryMemo: boolean;
  paymentMode: "test" | "live" | null;
  clientKey: string | null;
  /** 주문서에서 배송지 입력 시 같은 규칙으로 배송비를 다시 계산하기 위한 값 */
  shippingRules: ShippingRules;
  quote: CheckoutQuote;
};

export type CheckoutOrderResponse = {
  orderId: string;
  orderName: string;
  amount: number;
};
