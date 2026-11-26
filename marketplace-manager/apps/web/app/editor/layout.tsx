import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { EditorHeader } from "@/components/editor/editor-header";

export default async function EditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login?callbackUrl=/editor");
  }

  const role = (session.user as { role?: string }).role;
  if (role !== "CATALOG_MANAGER" && role !== "ADMIN") {
    redirect("/?error=unauthorized");
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <EditorHeader userName={session.user.name ?? "Usuario"} />
      <main className="max-w-lg mx-auto px-4 py-6 pb-24">
        {children}
      </main>
    </div>
  );
}
