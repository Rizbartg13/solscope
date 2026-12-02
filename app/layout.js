import "./globals.css";

export const metadata = {
  title: "SolScope — Solana DEX Risk Screener",
  description: "A transparent Solana pool screener with Donchian, ATR sizing, estimated execution costs, and an append-only decision log.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
