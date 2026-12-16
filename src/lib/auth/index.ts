import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { loginSchema } from "@/lib/validation/auth";
import { dentroDoLimite, ipDeHeaders } from "@/lib/rate-limit";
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
      authorize: async (raw, request) => {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) return null;

        const { email, senha } = parsed.data;

        // Rate limit AQUI, não só na server action de login: todo caminho que chega ao
        // bcrypt passa por authorize (inclusive /api/auth/callback/credentials direto).
        //
        // Dois baldes HARD, ambos incluindo o IP do atacante — por isso limitam o volume
        // de uma origem sem nunca trancar a dona da conta a partir do IP dela:
        //  - por IP (10/min): volume de uma origem;
        //  - por e-mail+IP (5/15min): foco numa conta a partir de uma origem.
        // Não existe balde HARD só por e-mail: ele seria DoS de lockout — um atacante
        // encheria o balde e a dona não entraria nem com a senha certa. O controle por conta
        // é um ATRASO progressivo (abaixo), não um bloqueio: a senha correta sempre passa.
        const ip = ipDeHeaders(request.headers);
        const emailKey = email.toLowerCase();
        const okIp = await dentroDoLimite("login-ip", ip, 10, "1 m");
        const okEmailIp = await dentroDoLimite("login-email-ip", `${emailKey}|${ip}`, 5, "15 m");
        if (!okIp || !okEmailIp) return null;

        // Controle por conta, contado ANTES do bcrypt (30/h por e-mail). Ao estourar NÃO
        // negamos — negar trancaria a dona mesmo com a senha certa, o DoS de lockout que as
        // revisões 1 e 3 barraram. Em vez disso atrasamos ~1s: a senha correta ainda entra
        // (só espera) e o bruteforce distribuído perde velocidade. CAPTCHA/proof-of-work
        // seriam mais fortes, mas fora do escopo e com risco próprio de self-DoS (conexões
        // presas). O atraso só dispara passando de 30 tentativas/h numa conta, raro no uso real.
        const okConta = await dentroDoLimite("login-email-fail", emailKey, 30, "1 h");
        if (!okConta) await new Promise((r) => setTimeout(r, 1000));

        const user = await db.user.findUnique({ where: { email } });
        const ok = !!user?.passwordHash && (await bcrypt.compare(senha, user.passwordHash));

        if (ok && user) {
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            senhaAlteradaEm: user.senhaAlteradaEm,
          };
        }
        return null;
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
