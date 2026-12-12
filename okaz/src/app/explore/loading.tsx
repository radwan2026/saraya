import { ProductGridSkeleton } from "@/components/ProductCard";
export default function Loading() {
  return <div className="mx-auto max-w-7xl px-4 py-6"><div className="mb-6 h-8 w-48 animate-pulse rounded bg-mist" /><ProductGridSkeleton /></div>;
}
