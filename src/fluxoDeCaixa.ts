// Dashboard > Financeiro > Fluxo de Caixa: o calendário do período (os valores ainda não são calculados).

export const PERIODOS_EM_DIAS = [30, 60, 100] as const;
export const PERIODO_PADRAO = 100;

const NOMES_DOS_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Datas AAAA-MM-DD seguidas, a partir de `inicio`. A conta é em UTC para não pular dia no horário de verão. */
export function diasDoPeriodo(inicio: string, quantidade: number): string[] {
  const data = new Date(`${inicio}T00:00:00Z`);
  return Array.from({ length: quantidade }, () => {
    const dia = data.toISOString().slice(0, 10);
    data.setUTCDate(data.getUTCDate() + 1);
    return dia;
  });
}

/** Junta os dias por mês, para o cabeçalho de duas linhas da linha do tempo. */
export function agruparPorMes(dias: string[]): { mes: string; nome: string; dias: string[] }[] {
  const grupos: { mes: string; nome: string; dias: string[] }[] = [];
  for (const dia of dias) {
    const mes = dia.slice(0, 7);
    let grupo = grupos[grupos.length - 1];
    if (!grupo || grupo.mes !== mes) {
      grupo = { mes, nome: `${NOMES_DOS_MESES[Number(mes.slice(5)) - 1]} ${mes.slice(0, 4)}`, dias: [] };
      grupos.push(grupo);
    }
    grupo.dias.push(dia);
  }
  return grupos;
}
