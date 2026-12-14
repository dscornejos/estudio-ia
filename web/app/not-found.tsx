import Link from "next/link";
import { Wordmark } from "@/components/brand";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6 py-16">
      <Wordmark href="/" size="text-lg" />
      <h1 className="text-2xl font-semibold tracking-tight">No encontramos esa página</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Puede que el enlace esté mal escrito o que el curso ya no exista.</p>
      <Link href="/estudio" className="self-start rounded-lg bg-blue-700 px-4 py-2.5 font-medium text-white transition hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500">
        Ir a mis cursos
      </Link>
    </main>
  );
}
