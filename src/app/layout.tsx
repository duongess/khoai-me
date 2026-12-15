import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Duong / Space — Interactive Portfolio",
  description: "Explore projects, technologies, and ideas through an interactive knowledge graph.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body>{children}</body></html>;
}
