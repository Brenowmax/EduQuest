"use server";

import {
  cadastrarAluno as cadastrarAlunoServico,
} from "@/src/lib/cadastro-alunos";

// ==========================================
// TIPOS
// ==========================================

type Resultado = {
  sucesso: boolean;
  mensagem: string;
};

// ==========================================
// CADASTRO INDIVIDUAL DE ALUNO
// ==========================================

export async function cadastrarAluno(
  escolaId: string,
  anoLetivoId: string,
  turmaId: string,
  nome: string,
  ra: string,
  senha: string
): Promise<Resultado> {

  return cadastrarAlunoServico(
    escolaId,
    anoLetivoId,
    turmaId,
    nome,
    ra,
    senha
  );

}
