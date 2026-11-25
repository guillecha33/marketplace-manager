/**
 * Layout del reproductor TV.
 * Sin sidebar, sin navegación administrativa, fondo negro.
 * Solo se sirve en tv.disfracesmary.com (host guard en middleware).
 */
export default function DisplayLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-black text-white">
      {children}
    </div>
  );
}
