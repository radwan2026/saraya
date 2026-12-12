import { Smartphone, Sofa, Refrigerator, Car, Wrench, Palette, Code, Hammer, GraduationCap, Package, Truck, Tag, type LucideIcon } from "lucide-react";
const ICONS: Record<string, LucideIcon> = {
  smartphone: Smartphone, sofa: Sofa, refrigerator: Refrigerator, car: Car, wrench: Wrench, palette: Palette, code: Code,
  hammer: Hammer, "graduation-cap": GraduationCap, package: Package, truck: Truck, tag: Tag,
};
export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const I = ICONS[name] ?? Tag;
  return <I className={className} aria-hidden />;
}
