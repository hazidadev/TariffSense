export function Prose({ children }: { children: React.ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-3xl space-y-6 px-4 py-12 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:pt-4 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_p]:text-muted-foreground [&_table]:w-full [&_table]:text-sm [&_td]:border-t [&_td]:py-2 [&_td]:pr-3 [&_th]:py-2 [&_th]:pr-3 [&_th]:text-left [&_ul]:space-y-1.5 [&_ul]:text-muted-foreground">
      {children}
    </article>
  );
}
