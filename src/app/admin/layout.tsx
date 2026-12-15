import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "주문 관리",
  robots: { index: false, follow: false },
};

// Access control lives in each page and API route (layouts are not a security
// boundary in the App Router); this layout only provides the shell.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen flex-1 bg-[#f4f3ef] px-4 pb-20 pt-24 sm:px-6 sm:pt-28 lg:px-8">
      <div className="mx-auto w-full max-w-7xl">{children}</div>
    </main>
  );
}
