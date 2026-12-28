export type Product = {
  specialDiscount?: { regularCents: number; percent: number } | null;
  specialUntil?: number | "manual" | null;
  newUntil?: number | null;
  newUntilOverride?: number | null;
  id: string;
  name: string;
  price: number;
  depositCents?: number;
  quantity: number;
  stockUnavailable?: boolean;
  imageId: string;
  description: string;
  location: string;
  order: number;
  useRelay?: boolean; // Use GPIO4 relay instead of keypad sequence
  nutrition?: {
    calories: number;
    fat: string;
    sugar: string;
    protein: string;
  };
};

export type CartItem = Product & {
  orderQuantity: number;
};

export type Sale = {
  id: string;
  vendingMachineId: string;
  productId: string;
  productName: string;
  quantity: number;
  amount: number;
  saleDate: { seconds: number; nanoseconds: number };
};
