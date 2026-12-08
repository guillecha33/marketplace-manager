/**
 * Configuración base de NextAuth — compatible con Edge Runtime.
 *
 * Esta configuración NO incluye el provider Credentials completo
 * (que usa bcryptjs, incompatible con Edge Runtime).
 *
 * Se usa exclusivamente en el middleware.ts para verificar si existe
 * una sesión JWT válida, sin necesitar bcryptjs.
 *
 * La configuración completa (con Credentials y bcryptjs) está en lib/auth.ts.
 */
import type { NextAuthConfig } from "next-auth";

export const authConfig: NextAuthConfig = {
  pages: { signIn: "/login" },
  session: {
    strategy: "jwt",
    maxAge:    30 * 24 * 60 * 60, // 30 días — sesión duradera para uso familiar
    updateAge: 24 * 60 * 60,      // renueva la cookie una vez al día
  },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role?: string }).role;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        (session.user as { role?: string }).role = token.role as string;
      }
      return session;
    },
  },
};
