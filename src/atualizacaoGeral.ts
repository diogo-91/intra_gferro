// "Atualizar tudo": formato trocado entre o servidor (atualizacaoGeral.ts) e o botão do topo da intranet.

export type SituacaoDaArea = 'aguardando' | 'atualizando' | 'ok' | 'erro';

export interface AreaAtualizada {
  id: string;
  nome: string;
  situacao: SituacaoDaArea;
  mensagem?: string;
  terminadaEm?: string;
}

export interface RespostaAtualizacaoGeral {
  rodando: boolean;
  iniciadaEm: string | null;
  terminadaEm: string | null;
  por: string | null;
  /** Preenchido enquanto ainda não dá para pedir outra rodada. */
  podeIniciarEm: string | null;
  areas: AreaAtualizada[];
}
