import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { btnPrimary, muted } from "@/components/styles";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6 py-16">
      <Wordmark href="/" />
      <h1 className="text-3xl font-extrabold tracking-tight">No encontramos esa página</h1>
      <p className={muted}>Puede que el enlace esté mal escrito o que el curso ya no exista.</p>
      <Link href="/estudio" className={`${btnPrimary} self-start`}>
        Ir a mis cursos
      </Link>
    </main>
  );
}
