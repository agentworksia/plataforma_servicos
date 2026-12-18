"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { signIn, signOut } from "@/lib/auth";
import { db } from "@/lib/db";
import { cadastroClienteSchema, loginSchema } from "@/lib/validation/auth";
import {
  cadastroProfissionalSchema,
  MAX_ARQUIVO_BYTES,
  MIME_DOCUMENTO,
  MIME_FOTO,
} from "@/lib/validation/profissional";
import { BUCKET, uploadArquivo } from "@/lib/storage";
import { painelHref } from "@/lib/auth/dal";
import { dentroDoLimite, ipDoPedido } from "@/lib/rate-limit";

const MSG_LIMITE = "Muitas tentativas. Espere alguns minutos e tente de novo.";

export type FormState = {
  errors?: Record<string, string[]>;
  message?: string;
  values?: Record<string, string | string[]>;
} | undefined;

export type LoginState = { error?: string } | undefined;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    senha: formData.get("senha"),
  });
  if (!parsed.success) {
    return { error: "Preencha e-mail e senha." };
  }

  // O rate limit do login fica no authorize() (lib/auth/index.ts), porque é o único ponto
  // por onde TODO caminho de login passa — inclusive /api/auth/callback/credentials direto.

  try {
    await signIn("credentials", { ...parsed.data, redirect: false });
  } catch (err) {
    if (err instanceof AuthError) {
      return { error: "E-mail ou senha incorretos." };
    }
    throw err;
  }

  const user = await db.user.findUnique({
    where: { email: parsed.data.email },
    select: { role: true },
  });
  redirect(user ? painelHref(user.role) : "/");
}

export async function cadastroClienteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const brutos = {
    nome: String(formData.get("nome") ?? ""),
    email: String(formData.get("email") ?? ""),
    telefone: String(formData.get("telefone") ?? ""),
    comoConheceu: String(formData.get("comoConheceu") ?? ""),
    tipo: String(formData.get("tipo") ?? "PF"),
    cnpj: String(formData.get("cnpj") ?? ""),
    razaoSocial: String(formData.get("razaoSocial") ?? ""),
    senha: String(formData.get("senha") ?? ""),
    confirmarSenha: String(formData.get("confirmarSenha") ?? ""),
    aceiteTermos: formData.get("aceiteTermos") === "on",
  };
  const manter = { nome: brutos.nome, email: brutos.email, telefone: brutos.telefone, comoConheceu: brutos.comoConheceu, tipo: brutos.tipo, cnpj: brutos.cnpj, razaoSocial: brutos.razaoSocial };

  const parsed = cadastroClienteSchema.safeParse(brutos);
  const comprovante = checarArquivo(formData.get("comprovanteResidencia"), MIME_DOCUMENTO, "o comprovante de residência");
  if (!parsed.success || typeof comprovante === "string") {
    const errors: Record<string, string[]> = parsed.success ? {} : { ...z.flattenError(parsed.error).fieldErrors };
    if (typeof comprovante === "string") errors.comprovanteResidencia = [comprovante];
    return { errors, values: manter };
  }
  const dados = parsed.data;

  // Limita por IP: a resposta "já existe conta" vaza quem tem cadastro (P1-4); sem teto,
  // dá para varrer e-mails em massa de graça. O rate limit corta a varredura.
  if (!(await dentroDoLimite("cadastro-ip", await ipDoPedido(), 10, "1 h"))) {
    return { message: MSG_LIMITE, values: manter };
  }

  const jaExiste = await db.user.findUnique({ where: { email: dados.email }, select: { id: true } });
  if (jaExiste) {
    return { errors: { email: ["Já existe uma conta com esse e-mail."] }, values: manter };
  }

  // Mesmo bucket privado dos documentos das profissionais: só o admin abre, por URL assinada.
  const comprovantePath = `clientes/${crypto.randomUUID()}/comprovante-residencia.${extensao(comprovante)}`;
  try {
    await uploadArquivo(BUCKET.documentos, comprovantePath, comprovante, comprovante.type);
  } catch (err) {
    console.error("[cadastro cliente] upload do comprovante falhou", err);
    return { message: "Não foi possível enviar o comprovante. Tente novamente.", values: manter };
  }

  const agora = new Date();
  await db.user.create({
    data: {
      name: dados.nome,
      email: dados.email,
      telefone: dados.telefone,
      comoConheceu: dados.comoConheceu,
      passwordHash: await bcrypt.hash(dados.senha, 10),
      role: "CLIENTE",
      aceiteTermosEm: agora,
      aceitePrivacidadeEm: agora,
      clientProfile: {
        create: {
          tipo: dados.tipo,
          cnpj: dados.tipo === "PJ" ? dados.cnpj : null,
          razaoSocial: dados.tipo === "PJ" ? dados.razaoSocial : null,
          comprovanteResidenciaPath: comprovantePath,
          comprovanteResidenciaNome: comprovante.name || null,
          comprovanteResidenciaEm: agora,
        },
      },
    },
  });

  try {
    await signIn("credentials", { email: dados.email, senha: dados.senha, redirect: false });
  } catch (err) {
    if (err instanceof AuthError) {
      // Conta criada mas o auto-login falhou — manda pro login manual.
      redirect("/login");
    }
    throw err;
  }

  redirect("/cliente");
}

function extensao(file: File): string {
  const sub = (file.type.split("/")[1] ?? "bin").toLowerCase();
  return sub === "jpeg" ? "jpg" : sub;
}

function checarArquivo(valor: unknown, mimes: string[], label: string): File | string {
  if (!(valor instanceof File) || valor.size === 0) return `Envie ${label}.`;
  if (valor.size > MAX_ARQUIVO_BYTES) return `${label}: tamanho máximo de ${MAX_ARQUIVO_BYTES / 1024 / 1024} MB.`;
  if (!mimes.includes(valor.type)) return `${label}: formato não aceito (use JPG, PNG${mimes.includes("application/pdf") ? " ou PDF" : ""}).`;
  return valor;
}

export async function cadastroProfissionalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const brutos = {
    nome: String(formData.get("nome") ?? ""),
    email: String(formData.get("email") ?? ""),
    telefone: String(formData.get("telefone") ?? ""),
    comoConheceu: String(formData.get("comoConheceu") ?? ""),
    cpf: String(formData.get("cpf") ?? ""),
    dataNascimento: String(formData.get("dataNascimento") ?? ""),
    bio: String(formData.get("bio") ?? ""),
    senha: String(formData.get("senha") ?? ""),
    confirmarSenha: String(formData.get("confirmarSenha") ?? ""),
    tiposServico: formData.getAll("tiposServico").map(String),
    serviceAreaIds: formData.getAll("serviceAreaIds").map(String),
    cep: String(formData.get("cep") ?? ""),
    logradouro: String(formData.get("logradouro") ?? ""),
    numeroEnd: String(formData.get("numeroEnd") ?? ""),
    complemento: String(formData.get("complemento") ?? ""),
    bairro: String(formData.get("bairro") ?? ""),
    cidade: String(formData.get("cidade") ?? ""),
    uf: String(formData.get("uf") ?? ""),
    repassePixTipo: String(formData.get("repassePixTipo") ?? ""),
    repassePixChave: String(formData.get("repassePixChave") ?? ""),
    aceiteTermos: formData.get("aceiteTermos") === "on",
    consentimentoDocumentos: formData.get("consentimentoDocumentos") === "on",
  };
  const manter: Record<string, string | string[]> = {
    nome: brutos.nome,
    email: brutos.email,
    telefone: brutos.telefone,
    comoConheceu: brutos.comoConheceu,
    cpf: brutos.cpf,
    dataNascimento: brutos.dataNascimento,
    bio: brutos.bio,
    tiposServico: brutos.tiposServico,
    serviceAreaIds: brutos.serviceAreaIds,
    cep: brutos.cep,
    logradouro: brutos.logradouro,
    numeroEnd: brutos.numeroEnd,
    complemento: brutos.complemento,
    bairro: brutos.bairro,
    cidade: brutos.cidade,
    uf: brutos.uf,
    repassePixTipo: brutos.repassePixTipo,
    repassePixChave: brutos.repassePixChave,
  };

  const parsed = cadastroProfissionalSchema.safeParse(brutos);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values: manter };
  }
  const dados = parsed.data;

  // Cada cadastro grava dois arquivos no Storage com a service-role key. Sem teto por IP,
  // dá para encher o bucket e a fila de aprovação (P1-3). Limita antes de qualquer upload.
  if (!(await dentroDoLimite("cadastro-prof-ip", await ipDoPedido(), 5, "1 h"))) {
    return { message: MSG_LIMITE, values: manter };
  }

  const foto = checarArquivo(formData.get("fotoPerfil"), MIME_FOTO, "a foto de perfil");
  const documento = checarArquivo(formData.get("documento"), MIME_DOCUMENTO, "o documento com foto");
  const comprovante = checarArquivo(formData.get("comprovanteResidencia"), MIME_DOCUMENTO, "o comprovante de residência");
  const errosArquivo: Record<string, string[]> = {};
  if (typeof foto === "string") errosArquivo.fotoPerfil = [foto];
  if (typeof documento === "string") errosArquivo.documento = [documento];
  if (typeof comprovante === "string") errosArquivo.comprovanteResidencia = [comprovante];
  if (Object.keys(errosArquivo).length) return { errors: errosArquivo, values: manter };

  const jaExiste = await db.user.findUnique({ where: { email: dados.email }, select: { id: true } });
  if (jaExiste) {
    return { errors: { email: ["Já existe uma conta com esse e-mail."] }, values: manter };
  }

  const areas = await db.serviceArea.findMany({
    where: { id: { in: dados.serviceAreaIds }, ativo: true },
    select: { id: true },
  });
  if (areas.length !== dados.serviceAreaIds.length) {
    return { errors: { serviceAreaIds: ["Alguma região selecionada não é válida."] }, values: manter };
  }

  // Sobe os arquivos antes de criar o registro. Se algo falhar aqui, nada é persistido.
  const marcador = crypto.randomUUID();
  const fotoPath = `pendentes/${marcador}/foto.${extensao(foto as File)}`;
  const docPath = `pendentes/${marcador}/documento.${extensao(documento as File)}`;
  const comprovantePath = `pendentes/${marcador}/comprovante-residencia.${extensao(comprovante as File)}`;
  try {
    await uploadArquivo(BUCKET.perfil, fotoPath, foto as File, (foto as File).type);
    await uploadArquivo(BUCKET.documentos, docPath, documento as File, (documento as File).type);
    await uploadArquivo(BUCKET.documentos, comprovantePath, comprovante as File, (comprovante as File).type);
  } catch (err) {
    console.error("[cadastro profissional] upload falhou", err);
    return { message: "Não foi possível enviar os arquivos. Tente novamente.", values: manter };
  }

  const agora = new Date();
  await db.user.create({
    data: {
      name: dados.nome,
      email: dados.email,
      telefone: dados.telefone,
      comoConheceu: dados.comoConheceu,
      passwordHash: await bcrypt.hash(dados.senha, 10),
      role: "PROFISSIONAL",
      aceiteTermosEm: agora,
      aceitePrivacidadeEm: agora,
      professionalProfile: {
        create: {
          status: "PENDENTE",
          bio: dados.bio || null,
          cpf: dados.cpf,
          dataNascimento: new Date(dados.dataNascimento),
          tiposServico: dados.tiposServico,
          repassePixTipo: dados.repassePixTipo,
          repassePixChave: dados.repassePixChave,
          cep: dados.cep,
          logradouro: dados.logradouro,
          numeroEnd: dados.numeroEnd,
          complemento: dados.complemento || null,
          bairro: dados.bairro,
          cidade: dados.cidade,
          uf: dados.uf,
          fotoUrl: fotoPath,
          areas: { create: dados.serviceAreaIds.map((serviceAreaId) => ({ serviceAreaId })) },
          documentos: {
            create: [
              {
                tipo: "IDENTIDADE",
                storagePath: docPath,
                nomeArquivo: (documento as File).name || null,
              },
              {
                tipo: "COMPROVANTE_ENDERECO",
                storagePath: comprovantePath,
                nomeArquivo: (comprovante as File).name || null,
              },
            ],
          },
        },
      },
    },
  });

  try {
    await signIn("credentials", { email: dados.email, senha: dados.senha, redirect: false });
  } catch (err) {
    if (err instanceof AuthError) redirect("/login");
    throw err;
  }

  redirect("/profissional");
}

export async function logoutAction() {
  await signOut({ redirectTo: "/" });
}
