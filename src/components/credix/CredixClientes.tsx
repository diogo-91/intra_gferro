import React, { useMemo, useState } from 'react';
import { Plus, UserCheck, UserPlus, UserX, Users } from 'lucide-react';
import { api, useCredix } from '../../credix/CredixContext';
import { dinheiro, iniciais, semAcento, type Cliente } from '../../credix/dados';
import { botao, campo, Cartao, Indicador, MenuDeAcoes, Modal, Paginacao, Pilula, rotulo, Titulo } from './ui';

// Credix > Clientes: cadastro de clientes, com o total de pedidos de cada um.

const CORES = ['#1d5fd1', '#12a150', '#7b5be0', '#f0522f', '#0f9ec2', '#c2410c', '#b8307a'];

const FormularioDoCliente: React.FC<{ cliente: Cliente | null; aoFechar: () => void }> = ({ cliente, aoFechar }) => {
  const c = useCredix();
  const [f, setF] = useState({ name: cliente?.name ?? '', email: cliente?.email ?? '', doc: cliente?.doc ?? '', phone: cliente?.phone ?? '', city: cliente?.city ?? '', active: cliente?.active === false ? '0' : '1' });
  const muda = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((a) => ({ ...a, [k]: e.target.value }));
  const salvar = c.tentar(async (e: React.FormEvent) => {
    e.preventDefault();
    const corpo = { name: f.name.trim(), email: f.email.trim(), doc: f.doc.trim(), phone: f.phone.trim(), city: f.city.trim(), active: f.active === '1' };
    if (cliente) await api.put(`/clients/${cliente.id}`, corpo); else await api.post('/clients', corpo);
    await c.recarregarClientes();
    c.aviso(cliente ? 'Cliente atualizado' : 'Cliente cadastrado com sucesso');
    aoFechar();
  });
  return (
    <Modal titulo={cliente ? 'Editar cliente' : 'Novo cliente'} aoFechar={aoFechar}>
      <form onSubmit={(e) => void salvar(e)} className="grid gap-3 sm:grid-cols-2">
        <label className={`${rotulo} sm:col-span-2`}>Nome<input autoFocus required value={f.name} onChange={muda('name')} className={campo} /></label>
        <label className={rotulo}>E-mail<input type="email" value={f.email} onChange={muda('email')} className={campo} /></label>
        <label className={rotulo}>CPF / CNPJ<input value={f.doc} onChange={muda('doc')} className={campo} /></label>
        <label className={rotulo}>Telefone<input value={f.phone} onChange={muda('phone')} className={campo} /></label>
        <label className={rotulo}>Cidade<input value={f.city} onChange={muda('city')} className={campo} /></label>
        <label className={rotulo}>Status<select value={f.active} onChange={muda('active')} className={campo}><option value="1">Ativo</option><option value="0">Inativo</option></select></label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className={botao.suave} onClick={aoFechar}>Cancelar</button>
          <button type="submit" className={botao.primario}>{cliente ? 'Salvar' : 'Cadastrar'}</button>
        </div>
      </form>
    </Modal>
  );
};

export const CredixClientes: React.FC = () => {
  const c = useCredix();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('');
  const [pagina, setPagina] = useState(1);
  const [janela, setJanela] = useState<'novo' | Cliente | null>(null);
  const porPagina = c.config?.pageSize ?? 10;

  const total = c.clientes.length, ativos = c.clientes.filter((x) => x.active).length;
  const limite = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const novos = c.clientes.filter((x) => x.since >= limite).length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  const numeros = useMemo(() => {
    const m = new Map<number, { qtde: number; total: number }>();
    for (const o of c.pedidos) if (o.clientId != null) { const a = m.get(o.clientId) ?? { qtde: 0, total: 0 }; a.qtde++; a.total += o.total; m.set(o.clientId, a); }
    return m;
  }, [c.pedidos]);

  const lista = useMemo(() => {
    const q = semAcento(busca).trim();
    return c.clientes.filter((x) => (status === '' || x.active === (status === '1')) && (!q || semAcento([x.name, x.email, x.doc, x.phone, x.city].join(' ')).includes(q)));
  }, [c.clientes, busca, status]);
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const paginaAtual = Math.min(pagina, paginas);
  const fatia = lista.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);

  const alternar = c.tentar(async (x: Cliente) => { await api.put(`/clients/${x.id}`, { active: !x.active }); await c.recarregarClientes(); c.aviso(!x.active ? 'Cliente ativado' : 'Cliente inativado'); });
  const excluir = c.tentar(async (x: Cliente) => {
    const n = numeros.get(x.id)?.qtde ?? 0;
    const pergunta = n ? `Este cliente possui ${n} pedido${n > 1 ? 's' : ''}. Os pedidos serão mantidos sem cliente vinculado. Excluir mesmo assim?` : c.config?.confirmDelete ? 'Excluir este cliente? Essa ação não pode ser desfeita.' : '';
    if (pergunta && !window.confirm(pergunta)) return;
    await api.del(`/clients/${x.id}`);
    await Promise.all([c.recarregarClientes(), c.recarregarPedidos()]);
    c.aviso('Cliente excluído');
  });

  return (
    <div className="space-y-4">
      <Titulo titulo="Clientes" descricao="Cadastro de clientes e o total de pedidos de cada um."
        acoes={<button type="button" className={botao.primario} onClick={() => setJanela('novo')}><Plus className="h-4 w-4" aria-hidden="true" /> Novo cliente</button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador rotulo="Total de clientes" valor={total} tom="azul" icone={<Users className="h-5 w-5" />} legenda="na base" />
        <Indicador rotulo="Clientes ativos" valor={ativos} tom="verde" icone={<UserCheck className="h-5 w-5" />} legenda={`${pct(ativos)}% da base`} />
        <Indicador rotulo="Clientes inativos" valor={total - ativos} tom="vermelho" icone={<UserX className="h-5 w-5" />} legenda={`${pct(total - ativos)}% da base`} />
        <Indicador rotulo="Novos clientes" valor={novos} tom="roxo" icone={<UserPlus className="h-5 w-5" />} legenda="últimos 30 dias" />
      </div>
      <Cartao>
        <div className="flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-[200px] flex-1 text-[11px] font-bold text-[#66635d]">Buscar
            <input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder="Nome, e-mail, documento, cidade…" className={campo} />
          </label>
          <label className="text-[11px] font-bold text-[#66635d]">Status
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPagina(1); }} className={campo}><option value="">Todos</option><option value="1">Ativos</option><option value="0">Inativos</option></select>
          </label>
        </div>
        {lista.length === 0 ? (
          <p className="px-4 pb-6 text-center text-xs text-[#66635d]">{total ? 'Nenhum cliente encontrado.' : 'Nenhum cliente cadastrado ainda.'}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-[#141414] text-left text-white"><tr>{['Cliente', 'Documento', 'Telefone', 'Cidade', 'Pedidos', 'Valor total', 'Status', ''].map((t, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-bold">{t}</th>)}</tr></thead>
                <tbody>
                  {fatia.map((x) => {
                    const n = numeros.get(x.id);
                    return (
                      <tr key={x.id} className="border-t border-black/[0.06]">
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: CORES[x.id % CORES.length] }}>{iniciais(x.name)}</span>
                            <span className="min-w-0"><strong className="block truncate">{x.name}</strong><small className="block truncate text-[#9a978f]">{x.email}</small></span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">{x.doc}</td>
                        <td className="px-3 py-2.5">{x.phone || '—'}</td>
                        <td className="px-3 py-2.5">{x.city || '—'}</td>
                        <td className="px-3 py-2.5">{n?.qtde ?? 0}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">{dinheiro(n?.total ?? 0)}</td>
                        <td className="px-3 py-2.5">{x.active ? <Pilula tom="verde" icone="ok">Ativo</Pilula> : <Pilula tom="cinza" icone="nao">Inativo</Pilula>}</td>
                        <td className="px-3 py-2.5 text-right">
                          <MenuDeAcoes rotulo={`Ações de ${x.name}`} itens={[
                            { nome: 'Ver pedidos', aoClicar: () => { c.setFiltroCliente(x.id); c.irPara('credix-pedidos'); } },
                            { nome: 'Editar cliente', aoClicar: () => setJanela(x) },
                            { nome: x.active ? 'Inativar cliente' : 'Ativar cliente', aoClicar: () => void alternar(x) },
                            { nome: 'Excluir cliente', perigo: true, aoClicar: () => void excluir(x) },
                          ]} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Paginacao pagina={paginaAtual} paginas={paginas} total={lista.length} porPagina={porPagina} aoMudar={setPagina} />
          </>
        )}
      </Cartao>
      {janela && <FormularioDoCliente cliente={janela === 'novo' ? null : janela} aoFechar={() => setJanela(null)} />}
    </div>
  );
};
