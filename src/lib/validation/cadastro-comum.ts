import { z } from "zod";

const digitos = (v: string) => v.replace(/\D/g, "");

export const COMO_CONHECEU = [
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "TIKTOK", label: "TikTok" },
  { value: "INDICACAO", label: "Indicação" },
  { value: "GOOGLE", label: "Google" },
  { value: "OUTROS", label: "Outros" },
] as const;

export const LABEL_COMO_CONHECEU: Record<string, string> = Object.fromEntries(
  COMO_CONHECEU.map((o) => [o.value, o.label]),
);

export const comoConheceuSchema = z.enum(["INSTAGRAM", "TIKTOK", "INDICACAO", "GOOGLE", "OUTROS"], {
  error: "Conte como conheceu a plataforma",
});

/**
 * Celular, não telefone fixo: é o canal de contato da equipe (WhatsApp), e fixo não
 * recebe mensagem. DDD + 9 + oito dígitos.
 */
export const celularSchema = z
  .string()
  .trim()
  .transform(digitos)
  .refine((v) => /^[1-9]{2}9\d{8}$/.test(v), "Celular com DDD, 11 dígitos (ex.: 41 99999-9999)");
