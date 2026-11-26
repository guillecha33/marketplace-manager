import { auth } from "@/lib/auth";
import { EditorHome } from "@/components/editor/editor-home";

export default async function EditorPage() {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id ?? "";
  return <EditorHome userId={userId} />;
}
