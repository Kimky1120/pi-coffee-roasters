import type { Metadata } from "next";
import { PaymentResultContent } from "@/components/shop/PaymentResultContent";
import { getSessionUser } from "@/lib/orders/server";

export const metadata: Metadata = {
  title: "결제 결과",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<{
  paymentKey?: string | string[];
  orderId?: string | string[];
  amount?: string | string[];
}>;

function readSingle(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const user = await getSessionUser();

  return (
    <PaymentResultContent
      paymentKey={readSingle(params.paymentKey)}
      orderId={readSingle(params.orderId)}
      amount={readSingle(params.amount)}
      isMember={Boolean(user)}
    />
  );
}
