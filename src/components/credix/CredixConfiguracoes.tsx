import React, { useEffect, useState } from 'react';
import { api, useCredix } from '../../credix/CredixContext';
import { carimbo, dinheiro, iniciais, plural, type Configuracoes } from '../../credix/dados';
import { botao, campo, Cartao, PilulaPagamento, rotulo, Titulo } from './ui';

// Credix > Configurações: perfil, empresa, preferências de uso e notificações. O login é o da intranet.

type Painel = 'perfil' | 'empresa' | 'preferencias' | 'notificacoes';
const PAINEIS: [Painel, string][] = [['perfil', 'Perfil'], ['empresa', 'Empresa'], ['preferencias', 'Preferências'], ['notificacoes', 'Notificações']];

const Interruptor: React.FC<{ nome: string; descricao: string; marcado: boolean; aoMudar: (v: boolean) => void }> = ({ nome, descricao, marcado, aoMudar }) => (
  <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
    <span><span className="block text-sm font-bold">{nome}</span><span className="block text-xs text-[#66635d]">{descricao}</span></span>
    <input type="checkbox" role="switch" checked={marcado} onChange={(e) => aoMudar(e.target.checked)} className="h-5 w-5 shrink-0 accent-yellow-500" />
  </label>
);

export const CredixConfiguracoes: React.FC = () => {
  const c = useCredix();
  const [painel, setPainel] = useState<Painel>('perfil');
  const [f, setF] = useState<Configuracoes | null>(c.config);
  useEffect(() => { setF(c.config); }, [c.config]);
  useEffect(() => { void c.recarregarPagamentos().catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return null;

  const texto = (k: keyof Configuracoes) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const salvar = c.tentar(async (e: React.FormEvent) => {
    e.preventDefault();
    c.setConfig(await api.put<Configuracoes>('/settings', { ...f, pageSize: Number(f.pageSize) }));
    c.aviso('Configurações salvas');
  });
  const restaurar = c.tentar(async () => {
    if (!window.confirm('Restaurar todas as configurações para o padrão?')) return;
    c.setConfig(await api.del<Configuracoes>('/settings'));
    c.aviso('Configurações restauradas');
  });

  const recentes = c.pagamentos.slice(0, 5);
  const aprovados = c.pagamentos.filter((p) => p.status === 'approved');

  return (
    <div className="space-y-4">
      <Titulo titulo="Configurações" descricao="Preferências do Credix. O acesso é feito com o login da intranet." />
      <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Seções" className="flex gap-2 overflow-x-auto lg:flex-col">
          {PAINEIS.map(([id, nome]) => (
            <button key={id} type="button" aria-current={painel === id ? 'page' : undefined} onClick={() => setPainel(id)}
              className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-left text-xs font-bold transition ${painel === id ? 'bg-[#141414] text-white' : 'bg-white ring-1 ring-black/[0.06] hover:bg-[#f3f2ef]'}`}>{nome}</button>
          ))}
        </nav>

        <form onSubmit={(e) => void salvar(e)} className="space-y-4">
          <Cartao className="p-5">
            {painel === 'perfil' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-yellow-400 text-sm font-bold">{iniciais(f.name)}</span><div><p className="text-sm font-bold">{f.name || 'Sem nome'}</p><p className="text-xs text-[#66635d]">{f.role || '—'}</p></div></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={rotulo}>Nome<input value={f.name} onChange={texto('name')} maxLength={200} className={campo} /></label>
                  <label className={rotulo}>Cargo<input value={f.role} onChange={texto('role')} className={campo} /></label>
                  <label className={rotulo}>E-mail<input type="email" value={f.email} onChange={texto('email')} className={campo} /></label>
                  <label className={rotulo}>Telefone<input value={f.phone} onChange={texto('phone')} className={campo} /></label>
                </div>
                <div className="border-t border-black/[0.06] pt-4">
                  <h3 className="text-sm font-bold">Meus pagamentos</h3>
                  <p className="mb-2 text-[11px] text-[#66635d]">{c.pagamentos.length ? `${plural(aprovados.length, 'aprovado', 'aprovados')} • ${dinheiro(aprovados.reduce((s, p) => s + p.total, 0))} pagos` : ''}</p>
                  {recentes.length ? recentes.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 border-t border-black/[0.06] py-2 text-xs first:border-t-0">
                      <span className="w-10 font-bold">#{p.id}</span>
                      <span className="flex-1"><b className="tabular-nums">{dinheiro(p.total)}</b><small className="block text-[#9a978f]">{carimbo(p.paidAt && p.status === 'approved' ? p.paidAt : p.createdAt)} · {plural(p.items.length, 'pedido', 'pedidos')}</small></span>
                      <PilulaPagamento status={p.status} />
                    </div>
                  )) : <p className="text-xs text-[#66635d]">Você ainda não fez nenhum pagamento.</p>}
                  {c.pagamentos.length > 0 && <button type="button" className="mt-2 text-xs font-bold underline" onClick={() => { c.setAbaPagamentos(true); c.irPara('credix-loja'); }}>Ver histórico completo</button>}
                </div>
              </div>
            )}
            {painel === 'empresa' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`${rotulo} sm:col-span-2`}>Razão social<input value={f.company} onChange={texto('company')} className={campo} /></label>
                <label className={rotulo}>CNPJ<input value={f.cnpj} onChange={texto('cnpj')} className={campo} /></label>
                <label className={rotulo}>Cidade<input value={f.companyCity} onChange={texto('companyCity')} className={campo} /></label>
                <label className={`${rotulo} sm:col-span-2`}>E-mail do financeiro<input type="email" value={f.financeEmail} onChange={texto('financeEmail')} className={campo} /></label>
              </div>
            )}
            {painel === 'preferencias' && (
              <div className="divide-y divide-black/[0.06]">
                <label className={`${rotulo} pb-3`}>Itens por página nas listas
                  <select value={f.pageSize} onChange={(e) => setF({ ...f, pageSize: Number(e.target.value) })} className={`${campo} !w-auto`}>{[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}</select>
                </label>
                <Interruptor nome="Confirmar antes de excluir" descricao="Pede uma confirmação ao excluir pedidos e clientes." marcado={f.confirmDelete} aoMudar={(v) => setF({ ...f, confirmDelete: v })} />
              </div>
            )}
            {painel === 'notificacoes' && (
              <div className="divide-y divide-black/[0.06]">
                <Interruptor nome="Sino de pedidos vencidos" descricao="Mostra o aviso com os pedidos em aberto vencidos." marcado={f.notifBell} aoMudar={(v) => setF({ ...f, notifBell: v })} />
                <Interruptor nome="Pedidos não pagos" descricao="Avisar sobre pedidos em aberto." marcado={f.notifUnpaid} aoMudar={(v) => setF({ ...f, notifUnpaid: v })} />
                <Interruptor nome="Novos clientes" descricao="Avisar quando um cliente for cadastrado." marcado={f.notifClients} aoMudar={(v) => setF({ ...f, notifClients: v })} />
                <Interruptor nome="Resumo semanal" descricao="Receber um resumo das vendas toda semana." marcado={f.notifWeekly} aoMudar={(v) => setF({ ...f, notifWeekly: v })} />
              </div>
            )}
          </Cartao>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={botao.primario}>Salvar alterações</button>
            <button type="button" className={botao.suave} onClick={() => setF(c.config)}>Descartar</button>
            <button type="button" className={`${botao.perigo} ml-auto`} onClick={() => void restaurar()}>Restaurar padrão</button>
          </div>
        </form>
      </div>
    </div>
  );
};
