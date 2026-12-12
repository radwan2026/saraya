export default function StaticLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-4xl px-4 py-10"><article className="prose-okaz space-y-5 leading-8 text-charcoal/85">{children}</article></div>;
}
