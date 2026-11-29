import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">That page doesn&apos;t exist, but your saving might.</p>
      <Link href="/check" className={buttonVariants({ size: "lg", className: "h-12 px-5" })}>Check my home</Link>
    </div>
  );
}
