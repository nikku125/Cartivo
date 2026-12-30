import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/context/AuthContext";
import { CurrencyProvider } from "@/context/CurrencyContext";
import { CartProvider } from "@/context/CartContext";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { CurrencyMain } from "@/components/layout/CurrencyMain";
import { ChunkErrorRecovery } from "@/components/layout/ChunkErrorRecovery";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: {
    default: "Cartivo — Curated Multi-Vendor Marketplace",
    template: "%s | Cartivo",
  },
  description:
    "Discover design-forward products from independent, verified sellers worldwide on Cartivo.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <ToastProvider>
          <ChunkErrorRecovery />
          <AuthProvider>
            <CurrencyProvider>
              <CartProvider>
                <Navbar />
                <CurrencyMain>{children}</CurrencyMain>
                <Footer />
              </CartProvider>
            </CurrencyProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
