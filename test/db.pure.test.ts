// ============================================================
// SILLAGE LAB - TESTES DAS FUNCOES PURAS DE MACERACAO / STATUS
// Arquivo: test/db.pure.test.ts
// Fase 2A: valida mesmoDia, gerarMarcos, calcularStatusLote,
// diasDesdeProducao e loteEmMaceracao de src/data/db.ts.
//
// IMPORTANTE: src/data/db.ts importa ./firebase, que inicializa
// o Firebase de producao no topo do modulo. O vi.mock abaixo e
// hoisted pelo Vitest e impede essa inicializacao, garantindo que
// nenhum acesso ao Firebase real aconteca durante os testes.
// ============================================================

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/data/firebase', () => ({
  db: {},
  LAB_PATH: 'laboratorio/sillage',
}));

import {
  calcularStatusLote,
  diasDesdeProducao,
  gerarMarcos,
  loteEmMaceracao,
  mesmoDia,
} from '../src/data/db';
import { criarLote } from './fixtures';

import type { IMarcoMaceracao } from '../src/models';

const local = (ano: number, mes: number, dia: number, hora = 12) =>
  new Date(ano, mes - 1, dia, hora, 0, 0, 0);

const iso = (ano: number, mes: number, dia: number, hora = 12) =>
  local(ano, mes, dia, hora).toISOString();

const marco = (dias: number, mes: number, dia: number): IMarcoMaceracao => ({
  dias,
  data: iso(2026, mes, dia),
  atingido: false,
});

const diasEntre = (a: string, b: string) =>
  Math.round(
    (new Date(b).getTime() - new Date(a).getTime()) / (1000 * 60 * 60 * 24)
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(local(2026, 6, 20, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('db - mesmoDia', () => {
  it('DB-01 considera o mesmo dia em horarios diferentes', () => {
    expect(mesmoDia(local(2026, 6, 20, 1), iso(2026, 6, 20, 23))).toBe(true);
  });

  it('DB-02 diferencia dias consecutivos', () => {
    expect(mesmoDia(local(2026, 6, 20, 23), local(2026, 6, 21, 1))).toBe(
      false
    );
  });
});

describe('db - gerarMarcos', () => {
  it('DB-03 gera marcos de 7, 15 e 30 dias', () => {
    const marcos = gerarMarcos(iso(2026, 6, 1), [7, 15, 30]);

    expect(marcos.map((m) => m.dias)).toEqual([7, 15, 30]);
    expect(
      marcos.map((m) => diasEntre(iso(2026, 6, 1), m.data))
    ).toEqual([7, 15, 30]);
  });

  it('DB-04 identifica marcos atingidos e futuros', () => {
    const marcos = gerarMarcos(iso(2026, 6, 1), [7, 15, 30]);

    expect(marcos.map((m) => m.atingido)).toEqual([true, true, false]);
  });

  it('DB-05 nao marca como atingido nenhum marco futuro', () => {
    const marcos = gerarMarcos(iso(2026, 6, 18), [7, 15, 30]);

    expect(marcos.every((m) => m.atingido === false)).toBe(true);
    expect(marcos.every((m) => new Date(m.data) > new Date())).toBe(true);
  });
});

describe('db - calcularStatusLote', () => {
  it('DB-06 status manual tem prioridade sobre a data', () => {
    const lote = criarLote({
      statusManual: 'Descartado',
      dataPrevista: iso(2026, 6, 1),
      marcos: [marco(7, 6, 8)],
    });

    expect(calcularStatusLote(lote)).toBe('Descartado');
  });

  it('DB-07 retorna Pronto para Venda quando a data prevista ja passou', () => {
    const lote = criarLote({ dataPrevista: iso(2026, 6, 19) });

    expect(calcularStatusLote(lote)).toBe('Pronto para Venda');
  });

  it('DB-08 retorna Pronto para Teste quando o marco de 7 dias foi atingido', () => {
    const lote = criarLote({
      dataPrevista: iso(2026, 6, 30),
      marcos: [marco(7, 6, 8), marco(15, 6, 16), marco(30, 7, 1)],
    });

    expect(calcularStatusLote(lote)).toBe('Pronto para Teste');
  });

  it('DB-09 retorna Macerando antes do primeiro marco de 7 dias', () => {
    const lote = criarLote({
      dataPrevista: iso(2026, 6, 30),
      marcos: [marco(7, 6, 25)],
    });

    expect(calcularStatusLote(lote)).toBe('Macerando');
  });
});

describe('db - diasDesdeProducao', () => {
  it('DB-10 retorna 0 para producao no mesmo dia', () => {
    expect(diasDesdeProducao(local(2026, 6, 20, 0).toISOString())).toBe(0);
  });

  it('DB-11 conta os dias corridos desde a producao', () => {
    expect(diasDesdeProducao(iso(2026, 6, 10))).toBe(10);
  });
});

describe('db - loteEmMaceracao', () => {
  it('DB-12 true dentro do periodo de maceracao', () => {
    const lote = criarLote({
      dataProducao: iso(2026, 6, 10),
      dataPrevista: iso(2026, 6, 30),
    });

    expect(loteEmMaceracao(lote)).toBe(true);
  });

  it('DB-13 false antes do inicio', () => {
    const lote = criarLote({
      dataProducao: iso(2026, 6, 25),
      dataPrevista: iso(2026, 7, 10),
    });

    expect(loteEmMaceracao(lote)).toBe(false);
  });

  it('DB-14 false depois do termino', () => {
    const lote = criarLote({
      dataProducao: iso(2026, 6, 1),
      dataPrevista: iso(2026, 6, 19),
    });

    expect(loteEmMaceracao(lote)).toBe(false);
  });

  it('DB-15 false para lote descartado mesmo dentro do periodo', () => {
    const lote = criarLote({
      statusManual: 'Descartado',
      dataProducao: iso(2026, 6, 10),
      dataPrevista: iso(2026, 6, 30),
    });

    expect(loteEmMaceracao(lote)).toBe(false);
  });
});
