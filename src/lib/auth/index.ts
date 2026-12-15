import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { loginSchema } from "@/lib/validation/auth";
import type { Role } from "@/generated/prisma/enums";

export const { handlers, auth, signIn, signOut } = NextAuth({
  // O adapter fica pronto para provedores OAuth/e-mail no futuro. Com Credentials + JWT
  // a sessão não toca o banco a cada request.
  adapter: PrismaAdapter(db as never),
  trustHost: true,
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, senha: {} },
      authorize: async (raw) => {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) return null;

        const { email, senha } = parsed.data;
        const user = await db.user.findUnique({ where: { email } });
        if (!user?.passwordHash) return null;

        const ok = await bcrypt.compare(senha, user.passwordHash);
        if (!ok) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          senhaAlteradaEm: user.senhaAlteradaEm,
        };
      },
    }),
  ],
  // Explícito e curto: 7 dias em vez do padrão de 30. Reemitido a cada uso.
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as { role: Role; senhaAlteradaEm?: Date | null };
        token.role = u.role;
        token.pwdAt = u.senhaAlteradaEm ? u.senhaAlteradaEm.getTime() : 0;
        return token;
      }
      // Chamadas seguintes: confere no banco se a senha mudou desde que o token foi emitido.
      // Com estratégia JWT o deleteMany de sessão não derruba nada; esta checagem é o que
      // realmente encerra o acesso antigo depois de um reset ou troca de senha.
      if (token.sub) {
        const atual = await db.user.findUnique({
          where: { id: token.sub },
          select: { senhaAlteradaEm: true },
        });
        if (!atual) return null; // conta removida → token inválido
        const atualMs = atual.senhaAlteradaEm ? atual.senhaAlteradaEm.getTime() : 0;
        if ((token.pwdAt ?? 0) !== atualMs) return null; // senha trocada → derruba a sessão
      }
      return token;
    },
    session({ session, token }) {
      const role = (token as { role?: Role }).role;
      if (token.sub) session.user.id = token.sub;
      if (role) session.user.role = role;
      return session;
    },
  },
});
