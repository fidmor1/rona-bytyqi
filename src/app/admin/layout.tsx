import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: { default: "Admin · RONA BYTYQI", template: "%s · Admin · RONA BYTYQI" },
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-porcelain text-ink antialiased">{children}</body>
    </html>
  );
}
