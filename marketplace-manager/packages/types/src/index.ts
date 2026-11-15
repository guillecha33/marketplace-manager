export type ProductStatus = "ACTIVE" | "PAUSED" | "SOLD" | "OUT_OF_STOCK";
export type ListingStatus = "PENDING" | "PUBLISHED" | "PAUSED" | "SOLD" | "NEEDS_UPDATE";

export interface Product {
  id: string;
  sku: string;
  title: string;
  description: string;
  price: number;
  salePrice?: number | null;
  category: string;
  status: ProductStatus;
  stock: number;
  createdAt: Date;
  updatedAt: Date;
  images?: ProductImage[];
  variants?: ProductVariant[];
  listings?: Listing[];
  drafts?: ListingDraft[];
}

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  order: number;
  isCover: boolean;
}

export interface ProductVariant {
  id: string;
  productId: string;
  size?: string | null;
  color?: string | null;
  stock: number;
  sku?: string | null;
}

export interface Template {
  id: string;
  name: string;
  titleTpl: string;
  descTpl: string;
  category: string;
  createdAt: Date;
}

export interface ListingDraft {
  id: string;
  productId: string;
  title: string;
  description: string;
  templateId?: string | null;
  generatedAt: Date;
  product?: Product;
  template?: Template | null;
}

export interface Listing {
  id: string;
  productId: string;
  draftId?: string | null;
  fbUrl?: string | null;
  status: ListingStatus;
  publishedAt?: Date | null;
  confirmedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  product?: Product;
  draft?: ListingDraft | null;
  groups?: ListingGroup[];
}

export interface Group {
  id: string;
  name: string;
  fbUrl: string;
  city: string;
  categories: string;
  rules: string;
  active: boolean;
  createdAt: Date;
}

export interface ListingGroup {
  id: string;
  listingId: string;
  groupId: string;
  sharedAt?: Date | null;
  reminderAt?: Date | null;
  status: string;
  listing?: Listing;
  group?: Group;
}

export interface GenerateResult {
  title: string;
  description: string;
  variation1: { title: string; description: string };
  variation2: { title: string; description: string };
}
