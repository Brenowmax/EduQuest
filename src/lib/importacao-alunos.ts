// ==========================================
// CONFIGURACOES
// ==========================================

export const LIMITE_ALUNOS_IMPORTACAO = 100;

export const LIMITE_ARQUIVO_BYTES =
  5 * 1024 * 1024;

export const CABECALHOS = [
  "RA",
  "Nome",
  "Série",
  "Turma",
  "Senha",
];

// ==========================================
// TIPOS
// ==========================================

export type TurmaImportacao = {
  id: string;
  ano_letivo_id: string;
  nome: string;
  serie: number;
};

export type AlunoImportacao = {
  linha: number;
  ra: string;
  nome: string;
  serie: number;
  turma: string;
  turmaId: string | null;
  valido: boolean;
  erros: string[];
};

export type ResultadoImportacao = {
  alunos: AlunoImportacao[];
  total: number;
  validos: number;
  invalidos: number;
};

// ==========================================
// GERAR PLANILHA MODELO
// ==========================================

export async function baixarModeloAlunos(): Promise<void> {

  const { default: writeExcelFile } =
    await import("write-excel-file/browser");

  const cabecalho = CABECALHOS.map(
    (titulo) => ({
      type: String,
      value: titulo,
      fontWeight: "bold" as const,
      backgroundColor: "#185C37",
      textColor: "#FFFFFF",
      align: "center" as const,
      height: 26,
    })
  );

  const linhas = Array.from(
    { length: LIMITE_ALUNOS_IMPORTACAO },
    () => [
      {
        type: String,
        value: "",
        format: "@",
      },
      {
        type: String,
        value: "",
        format: "@",
      },
      null,
      {
        type: String,
        value: "",
        format: "@",
      },
      {
        type: String,
        value: "",
        format: "@",
      },
    ]
  );

  const dados = [
    cabecalho,
    ...linhas,
  ];

  await writeExcelFile(dados, {
    sheet: "Alunos",
    columns: [
      { width: 22 },
      { width: 45 },
      { width: 12 },
      { width: 12 },
      { width: 30 },
    ],
  }).toFile("EduQuest_Modelo_Alunos.xlsx");

}

// ==========================================
// FUNCOES AUXILIARES
// ==========================================

function texto(valor: unknown): string {

  if (
    typeof valor === "string" ||
    typeof valor === "number"
  ) {
    return String(valor).trim();
  }

  return "";

}

function normalizarRA(valor: unknown): string {

  return texto(valor)
    .replace(/[\s.\-]+/g, "")
    .toUpperCase();

}

function normalizarCabecalho(
  valor: unknown
): string {

  return texto(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

}

function normalizarTurma(
  valor: unknown,
  serie: number
): string {

  const turma = texto(valor)
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/°/g, "º");

  if (/^[A-Z]+$/.test(turma)) {
    return `${serie}º${turma}`;
  }

  return turma;

}

function celulaVazia(valor: unknown): boolean {

  return (
    valor === null ||
    valor === undefined ||
    (
      typeof valor === "string" &&
      valor.trim() === ""
    )
  );

}

// ==========================================
// LER PLANILHA
// ==========================================

export async function lerPlanilhaAlunos(
  arquivo: File,
  anoLetivoId: string,
  turmas: TurmaImportacao[]
): Promise<ResultadoImportacao> {

  // VALIDAR ARQUIVO

  if (!anoLetivoId) {

    throw new Error(
      "Selecione o ano letivo."
    );

  }

  if (
    !arquivo.name
      .toLowerCase()
      .endsWith(".xlsx")
  ) {

    throw new Error(
      "Selecione um arquivo no formato .xlsx."
    );

  }

  if (arquivo.size > LIMITE_ARQUIVO_BYTES) {

    throw new Error(
      "O arquivo excede o limite de 5 MB."
    );

  }

  const { readSheet } =
    await import("read-excel-file/browser");

  const linhas = await readSheet(arquivo);

  if (linhas.length === 0) {

    throw new Error(
      "A planilha está vazia."
    );

  }

  // VALIDAR CABECALHOS

  const cabecalho = linhas[0];

  const cabecalhosCorretos =
    CABECALHOS.every(
      (titulo, indice) =>
        normalizarCabecalho(
          cabecalho[indice]
        ) === normalizarCabecalho(titulo)
    );

  if (
    !cabecalhosCorretos ||
    cabecalho.slice(5).some(
      (valor) => !celulaVazia(valor)
    )
  ) {

    throw new Error(
      "Cabeçalhos inválidos. Utilize a planilha padrão do EduQuest."
    );

  }

  // IGNORAR LINHAS VAZIAS

  const registros = linhas
    .slice(1)
    .map((valores, indice) => ({
      valores,
      linha: indice + 2,
    }))
    .filter(({ valores }) =>
      valores.some(
        (valor) => !celulaVazia(valor)
      )
    );

  if (registros.length === 0) {

    throw new Error(
      "Nenhum aluno encontrado na planilha."
    );

  }

  if (
    registros.length >
    LIMITE_ALUNOS_IMPORTACAO
  ) {

    throw new Error(
      "A planilha excede o limite de 100 alunos."
    );

  }

  // TURMAS DO ANO SELECIONADO

  const turmasDisponiveis = turmas.filter(
    (turma) =>
      turma.ano_letivo_id === anoLetivoId
  );

  // CONTABILIZAR RAS REPETIDOS

  const contagemRAs =
    new Map<string, number>();

  for (const { valores } of registros) {

    const ra = normalizarRA(valores[0]);

    if (ra) {

      contagemRAs.set(
        ra,
        (contagemRAs.get(ra) ?? 0) + 1
      );

    }

  }

  // VALIDAR REGISTROS

  const alunos: AlunoImportacao[] =
    registros.map(({ valores, linha }) => {

      const erros: string[] = [];

      const ra =
        normalizarRA(valores[0]);

      const nome =
        texto(valores[1]);

      const serie =
        Number(texto(valores[2]));

      const turma =
        normalizarTurma(
          valores[3],
          serie
        );

      const senha =
        typeof valores[4] === "string"
          ? valores[4]
          : "";

      // RA

      if (!ra) {

        erros.push("RA obrigatório.");

      } else {

        if (typeof valores[0] !== "string") {

          erros.push(
            "O RA deve estar formatado como texto."
          );

        }

        if (
          !/^[0-9A-Z]+$/.test(ra) ||
          ra.length > 254
        ) {

          erros.push("RA inválido.");

        }

        if ((contagemRAs.get(ra) ?? 0) > 1) {

          erros.push(
            "RA duplicado na planilha."
          );

        }

      }

      // NOME

      if (
        typeof valores[1] !== "string" ||
        nome.length < 3 ||
        nome.length > 150
      ) {

        erros.push("Nome inválido.");

      }

      // SERIE

      if (
        !Number.isInteger(serie) ||
        serie < 1 ||
        serie > 9
      ) {

        erros.push("Série inválida.");

      }

      // TURMA

      const turmasEncontradas =
        turmasDisponiveis.filter(
          (item) =>
            item.nome === turma &&
            item.serie === serie
        );

      const turmaEncontrada =
        turmasEncontradas.length === 1
          ? turmasEncontradas[0]
          : null;

      if (!turmaEncontrada) {

        erros.push(
          turmasEncontradas.length > 1
            ? "Turma ambígua."
            : "Turma inexistente no ano letivo."
        );

      }

      // SENHA

      const tamanhoSenhaBytes =
        new TextEncoder()
          .encode(senha).length;

      if (senha.trim().length < 12) {

        erros.push(
          "A senha deve possuir pelo menos 12 caracteres."
        );

      }

      if (tamanhoSenhaBytes > 72) {

        erros.push(
          "A senha excede 72 bytes."
        );

      }

      // COLUNAS EXTRAS

      if (
        valores.slice(5).some(
          (valor) => !celulaVazia(valor)
        )
      ) {

        erros.push(
          "Existem dados em colunas não previstas."
        );

      }

      // NAO RETORNAR SENHAS NA PRE-VISUALIZACAO

      return {
        linha,
        ra,
        nome,
        serie,
        turma,
        turmaId: turmaEncontrada?.id ?? null,
        valido: erros.length === 0,
        erros,
      };

    });

  const validos = alunos.filter(
    (aluno) => aluno.valido
  ).length;

  return {
    alunos,
    total: alunos.length,
    validos,
    invalidos: alunos.length - validos,
  };

}
