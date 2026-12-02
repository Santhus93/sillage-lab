// ============================================================
// SILLAGE LAB - FIXTURES DE TESTE
// Arquivo: test/fixtures.ts
// Builders determinísticos para os modelos usados nos testes
// das funções puras de src/data/producao.ts.
// ============================================================

import type {
  IEmbalagem,
  IFormula,
  ILote,
  IMateriaPrima,
} from '../src/models';

const CRIADO_EM = '2026-01-01T12:00:00.000Z';

export function criarMateria(over: Partial<IMateriaPrima> = {}): IMateriaPrima {
  return {
    id: 'mp-a',
    nome: 'Oleo A',
    tipo: 'Corpo',
    unidade: 'ml',
    densidade: 1,
    estoqueAtual: 1000,
    estoqueMinimo: 0,
    custoPorUnidade: 0.1,
    ativo: true,
    criadoEm: CRIADO_EM,
    atualizadoEm: CRIADO_EM,
    ...over,
  };
}

export function criarFormula(over: Partial<IFormula> = {}): IFormula {
  return {
    id: 'f-1',
    perfumeId: 'p-1',
    versao: 1,
    itens: [{ materiaPrimaId: 'mp-a', percentual: 100 }],
    percentualConcentrado: 20,
    percentualAlcool: 78,
    percentualAgua: 2,
    ativa: true,
    criadoEm: CRIADO_EM,
    atualizadoEm: CRIADO_EM,
    ...over,
  };
}

export function criarEmbalagem(over: Partial<IEmbalagem> = {}): IEmbalagem {
  return {
    id: 'emb-vidro',
    nome: 'Vidro 50ml',
    tipo: 'Vidro',
    tamanhoMl: 50,
    custoUnitario: 2,
    estoqueAtual: 10,
    estoqueMinimo: 0,
    ativo: true,
    criadoEm: CRIADO_EM,
    atualizadoEm: CRIADO_EM,
    ...over,
  };
}

export function criarLote(over: Partial<ILote> = {}): ILote {
  return {
    id: 'lote-1',
    codigo: 'LOT-20260601-001',
    perfumeId: 'p-1',
    formulaId: 'f-1',
    volumeMl: 100,
    dataProducao: CRIADO_EM,
    maceracaoDias: 30,
    dataPrevista: CRIADO_EM,
    marcos: [],
    criadoEm: CRIADO_EM,
    atualizadoEm: CRIADO_EM,
    ...over,
  };
}
