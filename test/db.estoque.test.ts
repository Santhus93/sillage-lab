// ============================================================
// SILLAGE LAB - TESTES DE ESTOQUE E LOTES
// Arquivo: test/db.estoque.test.ts
// Fase 2B: valida baixa/estorno de estoque, custo geral, codigo
// sequencial, manutencoes, importacao invalida e reset.
//
// ISOLAMENTO: firebase/firestore, ../src/data/firebase e uuid
// sao totalmente mockados. Nenhum teste acessa servico externo,
// usa credenciais reais ou executa operacoes no banco real.
// ============================================================

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { SCHEMA_VERSION } from '../src/models';
import type { IPerfume } from '../src/models';
import {
  criarLote as criarLoteDb,
  desfazerManutencaoHoje,
  excluirLote,
  importarBackup,
  registrarManutencao,
  resetarTudo,
} from '../src/data/db';
import { criarLote } from './fixtures';

const h = vi.hoisted(() => {
  interface RefMock {
    path: string;
  }
  interface DocMock {
    id: string;
  }
  interface SnapshotDocMock {
    id: string;
    data: () => DocMock;
    ref: RefMock;
  }
  interface QuerySnapshotMock {
    docs: SnapshotDocMock[];
    forEach: (cb: (d: SnapshotDocMock) => void) => void;
  }
  interface DocSnapshotMock {
    exists: () => boolean;
    data: () => unknown;
  }
  interface BatchMock {
    set: Mock;
    update: Mock;
    delete: Mock;
    commit: Mock;
  }

  const batches: BatchMock[] = [];
  const docs = new Map<string, DocSnapshotMock>();
  const cols = new Map<string, DocMock[]>();

  const collection = vi.fn((_db: unknown, path: string): RefMock => ({ path }));
  const doc = vi.fn((_db: unknown, path: string): RefMock => ({ path }));
  const query = vi.fn((c: RefMock): RefMock => ({ path: c.path }));
  const where = vi.fn((campo: string, op: string, valor: unknown) => ({
    campo,
    op,
    valor,
  }));
  const increment = vi.fn((n: number) => ({ __increment: n }));

  const getDoc = vi.fn(
    async (ref: RefMock): Promise<DocSnapshotMock> =>
      docs.get(ref.path) ?? { exists: () => false, data: () => undefined }
  );

  const getDocs = vi.fn(async (alvo: RefMock): Promise<QuerySnapshotMock> => {
    const itens = cols.get(alvo.path) ?? [];
    const snapDocs: SnapshotDocMock[] = itens.map((item) => ({
      id: item.id,
      data: () => item,
      ref: { path: `${alvo.path}/${item.id}` },
    }));
    return { docs: snapDocs, forEach: (cb) => snapDocs.forEach(cb) };
  });

  const setDoc = vi.fn(async () => undefined);
  const deleteDoc = vi.fn(async () => undefined);

  const writeBatch = vi.fn((): BatchMock => {
    const batch: BatchMock = {
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn(async () => undefined),
    };
    batches.push(batch);
    return batch;
  });

  return {
    batches,
    docs,
    cols,
    collection,
    doc,
    query,
    where,
    increment,
    getDoc,
    getDocs,
    setDoc,
    deleteDoc,
    writeBatch,
  };
});

vi.mock('firebase/firestore', () => ({
  collection: h.collection,
  doc: h.doc,
  query: h.query,
  where: h.where,
  increment: h.increment,
  getDoc: h.getDoc,
  getDocs: h.getDocs,
  setDoc: h.setDoc,
  deleteDoc: h.deleteDoc,
  writeBatch: h.writeBatch,
}));

vi.mock('../src/data/firebase', () => ({
  db: {},
  LAB_PATH: 'laboratorio/sillage',
}));

vi.mock('uuid', () => ({ v4: () => 'uuid-teste' }));

const LAB = 'laboratorio/sillage';
const CRIADO_EM = '2026-01-01T12:00:00.000Z';

const pad = (n: number) => String(n).padStart(2, '0');

const local = (ano: number, mes: number, dia: number, hora = 12) =>
  new Date(ano, mes - 1, dia, hora, 0, 0, 0);

const data = (ano: number, mes: number, dia: number, hora = 12) =>
  `${ano}-${pad(mes)}-${pad(dia)}T${pad(hora)}:00:00`;

function perfume(over: Partial<IPerfume> = {}): IPerfume {
  return {
    id: 'p-1',
    codigo: 'PERF',
    nome: 'Perfume Teste',
    categoria: 'Unissex',
    familia: 'Floral',
    concentracao: 'EDP',
    status: 'Ativo',
    criadoEm: CRIADO_EM,
    atualizadoEm: CRIADO_EM,
    ...over,
  };
}

function configurarConfig() {
  h.docs.set(LAB, {
    exists: () => true,
    data: () => ({ config: { marcosPadrao: [7, 15, 30] } }),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(local(2026, 7, 1, 12));
  vi.clearAllMocks();
  h.batches.length = 0;
  h.docs.clear();
  h.cols.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('db.estoque - criacao de lote', () => {
  it('ST-01 baixa materias-primas quando baixarEstoque e true', async () => {
    configurarConfig();
    h.cols.set(`${LAB}/lotes`, []);
    h.cols.set(`${LAB}/perfumes`, [perfume()]);

    const lote = await criarLoteDb({
      perfumeId: 'p-1',
      formulaId: 'f-1',
      volumeMl: 100,
      dataProducao: data(2026, 7, 1),
      maceracaoDias: 30,
      consumo: [
        { materiaPrimaId: 'mp-a', nome: 'Oleo A', quantidade: 12.5, unidade: 'ml' },
      ],
      custoTotal: 50,
      baixarEstoque: true,
    });

    expect(lote.baixouEstoque).toBe(true);

    const batch = h.batches[0];
    expect(batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${LAB}/materiasPrimas/mp-a` }),
      expect.objectContaining({
        estoqueAtual: { __increment: -12.5 },
        atualizadoEm: expect.any(String),
      }),
      { merge: true }
    );
    expect(h.increment).toHaveBeenCalledWith(-12.5);
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it('ST-02 nao baixa estoque quando baixarEstoque nao e informado', async () => {
    configurarConfig();
    h.cols.set(`${LAB}/lotes`, []);
    h.cols.set(`${LAB}/perfumes`, [perfume()]);

    const lote = await criarLoteDb({
      perfumeId: 'p-1',
      formulaId: 'f-1',
      volumeMl: 100,
      dataProducao: data(2026, 7, 1),
      maceracaoDias: 30,
      consumo: [
        { materiaPrimaId: 'mp-a', nome: 'Oleo A', quantidade: 12.5, unidade: 'ml' },
      ],
      custoTotal: 50,
    });

    expect(lote.baixouEstoque).toBe(false);

    const batch = h.batches[0];
    expect(batch.set).toHaveBeenCalledTimes(1);
    expect(h.increment).not.toHaveBeenCalled();
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it('ST-03 calcula o custo geral somando insumos e embalagem', async () => {
    configurarConfig();
    h.cols.set(`${LAB}/lotes`, []);
    h.cols.set(`${LAB}/perfumes`, [perfume()]);

    const lote = await criarLoteDb({
      perfumeId: 'p-1',
      formulaId: 'f-1',
      volumeMl: 100,
      dataProducao: data(2026, 7, 1),
      maceracaoDias: 30,
      custoTotal: 50,
      custoEmbalagem: 8.5,
    });

    expect(lote.custoTotal).toBe(50);
    expect(lote.custoEmbalagem).toBe(8.5);
    expect(lote.custoGeral).toBe(58.5);
  });

  it('ST-04 gera codigo sequencial por data de producao', async () => {
    configurarConfig();
    h.cols.set(`${LAB}/perfumes`, [perfume()]);
    h.cols.set(`${LAB}/lotes`, [
      criarLote({
        id: 'l1',
        codigo: 'PERF-20260701-001',
        dataProducao: data(2026, 7, 1),
      }),
      criarLote({
        id: 'l2',
        codigo: 'PERF-20260701-002',
        dataProducao: data(2026, 7, 1),
      }),
    ]);

    const lote = await criarLoteDb({
      perfumeId: 'p-1',
      formulaId: 'f-1',
      volumeMl: 100,
      dataProducao: data(2026, 7, 1),
      maceracaoDias: 30,
    });

    expect(lote.codigo).toBe('PERF-20260701-003');
  });
});

describe('db.estoque - exclusao de lote', () => {
  it('ST-05 estorna materias-primas ao excluir lote baixado', async () => {
    const lote = criarLote({
      id: 'lote-1',
      baixouEstoque: true,
      consumo: [
        { materiaPrimaId: 'mp-a', nome: 'Oleo A', quantidade: 12.5, unidade: 'ml' },
      ],
    });
    h.docs.set(`${LAB}/lotes/lote-1`, {
      exists: () => true,
      data: () => lote,
    });

    await excluirLote('lote-1');

    const batch = h.batches[0];
    expect(batch.delete).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${LAB}/lotes/lote-1` })
    );
    expect(batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${LAB}/materiasPrimas/mp-a` }),
      expect.objectContaining({ estoqueAtual: { __increment: 12.5 } }),
      { merge: true }
    );
    expect(h.increment).toHaveBeenCalledWith(12.5);
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it('ST-06 nao estorna estoque quando o lote nao foi baixado', async () => {
    const lote = criarLote({
      id: 'lote-2',
      baixouEstoque: false,
      consumo: [
        { materiaPrimaId: 'mp-a', nome: 'Oleo A', quantidade: 12.5, unidade: 'ml' },
      ],
    });
    h.docs.set(`${LAB}/lotes/lote-2`, {
      exists: () => true,
      data: () => lote,
    });

    await excluirLote('lote-2');

    const batch = h.batches[0];
    expect(batch.set).not.toHaveBeenCalled();
    expect(h.increment).not.toHaveBeenCalled();
    expect(batch.delete).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${LAB}/lotes/lote-2` })
    );
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it('ST-07 estorna embalagens quando foram baixadas', async () => {
    const lote = criarLote({
      id: 'lote-3',
      baixouEstoqueEmbalagem: true,
      embalagemConsumo: [
        {
          embalagemId: 'emb-1',
          nome: 'Vidro 50ml',
          quantidadePorFrasco: 1,
          quantidadeTotal: 2,
          custoUnitario: 2,
          custoTotal: 4,
        },
      ],
    });
    h.docs.set(`${LAB}/lotes/lote-3`, {
      exists: () => true,
      data: () => lote,
    });

    await excluirLote('lote-3');

    const batch = h.batches[0];
    expect(batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${LAB}/embalagens/emb-1` }),
      expect.objectContaining({ estoqueAtual: { __increment: 2 } }),
      { merge: true }
    );
    expect(h.increment).toHaveBeenCalledWith(2);
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });
});

describe('db.estoque - manutencoes', () => {
  it('ST-08 registra e desfaz a manutencao do dia', async () => {
    configurarConfig();
    h.cols.set(`${LAB}/lotes`, [
      criarLote({ id: 'lote-1', dataProducao: data(2026, 6, 29) }),
    ]);

    const manutencao = await registrarManutencao({ loteId: 'lote-1' });

    expect(manutencao.diaMaceracao).toBe(2);
    expect(h.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${LAB}/manutencoes/uuid-teste` }),
      expect.objectContaining({
        loteId: 'lote-1',
        diaMaceracao: 2,
        acoes: ['Agitar', 'Arejar'],
      })
    );

    h.cols.set(`${LAB}/manutencoes`, [
      { id: 'm-hoje', data: data(2026, 7, 1, 8) },
      { id: 'm-ontem', data: data(2026, 6, 30, 8) },
    ]);

    await desfazerManutencaoHoje('lote-1');

    const batch = h.batches[0];
    expect(batch.delete).toHaveBeenCalledTimes(1);
    expect(batch.delete).toHaveBeenCalledWith(
      expect.objectContaining({ path: `${LAB}/manutencoes/m-hoje` })
    );
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });
});

describe('db.estoque - backup e reset', () => {
  it('ST-09 importacao invalida nao modifica dados', async () => {
    const invalidoJson = await importarBackup('{ isso nao e json');
    const invalidoEstrutura = await importarBackup(
      JSON.stringify({ perfumes: null })
    );

    expect(invalidoJson).toBe(false);
    expect(invalidoEstrutura).toBe(false);
    expect(h.writeBatch).not.toHaveBeenCalled();
    expect(h.setDoc).not.toHaveBeenCalled();
    expect(h.deleteDoc).not.toHaveBeenCalled();
    expect(h.increment).not.toHaveBeenCalled();
  });

  it('ST-10 reset apaga as colecoes e regrava a config padrao', async () => {
    h.cols.set(`${LAB}/perfumes`, [{ id: 'p1' }]);
    h.cols.set(`${LAB}/lotes`, [{ id: 'l1' }]);

    await resetarTudo();

    expect(h.getDocs).toHaveBeenCalledTimes(7);
    expect(h.batches).toHaveLength(7);
    h.batches.forEach((batch) => {
      expect(batch.commit).toHaveBeenCalledTimes(1);
    });

    const totalDeletes = h.batches.reduce(
      (total, batch) => total + batch.delete.mock.calls.length,
      0
    );
    expect(totalDeletes).toBe(2);

    expect(h.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: LAB }),
      expect.objectContaining({
        schemaVersion: SCHEMA_VERSION,
        config: expect.objectContaining({ nomeLab: 'Sillage Lab' }),
      })
    );
  });
});
