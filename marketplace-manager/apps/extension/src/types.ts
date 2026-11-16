export interface Product {
  id: string;
  sku: string;
  title: string;
  description: string;
  price: number;
  salePrice?: number | null;
  category: string;
  status: string;
  stock: number;
  images: { url: string; isCover: boolean; order: number }[];
  variants: { size?: string | null; color?: string | null; stock: number }[];
}

export interface Draft {
  id: string;
  title: string;
  description: string;
  generatedAt: string;
  product: Product;
}

export interface Group {
  id: string;
  name: string;
  fbUrl: string;
  city: string;
  categories: string;
  rules: string;
}

export interface PublishResult {
  productId: string;
  productTitle: string;
  draftTitle: string;
  destination: "marketplace" | "group";
  groupId?: string;
  groupName?: string;
  timestamp: string;
  status: "pending" | "confirmed" | "skipped";
  fbUrl?: string;
}

export interface Listing {
  id: string;
  productId: string;
  status: string;
  fbUrl: string | null;
  publishedAt: string | null;
  confirmedAt: string | null;
  createdAt: string;
  product: { title: string; sku: string };
  draft: { title: string } | null;
  groups: { group: { name: string } }[];
}
