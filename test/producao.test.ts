// ============================================================
// SILLAGE LAB - TESTES DAS FUNCOES PURAS DE PRODUCAO
// Arquivo: test/producao.test.ts
// Fase 1: valida os calculos existentes de src/data/producao.ts
// sem acessar Firebase e sem alterar regras de negocio.
// ============================================================

import { describe, expect, it } from 'vitest';

import {
  calcularEmbalagem,
  calcularFrascos,
  calcularProducao,
  montarConsumo,
  montarConsumoEmbalagem,
  moeda,
  qtd,
} from '../src/data/producao';
import { criarEmbalagem, criarFormula, criarMateria } from './fixtures';

describe('producao - concentrado, alcool e agua', () => {
  it('PT-01 calcula concentrado, alcool e agua a partir do volume total', () => {
    const calc = calcularProducao(criarFormula(), 1000, [criarMateria()]);

    expect(calc.volumeTotalMl).toBe(1000);
    expect(calc.volumeConcentradoMl).toBe(200); // 1000 * 20%
    expect(calc.volumeAlcoolMl).toBe(780); // 1000 * 78%
    expect(calc.volumeAguaMl).toBe(20); // 1000 * 2%

    expect(calc.itens).toHaveLength(1);
    expect(calc.itens[0].quantidade).toBe(200); // 100% do concentrado (200 ml)
    expect(calc.itens[0].custo).toBe(20); // 200 ml * R$ 0,10
    expect(calc.custoTotal).toBe(20);
    expect(calc.custoPorMl).toBe(0.02); // 20 / 1000
  });

  it('PT-02 converte ml para gramas usando a densidade', () => {
    const calc = calcularProducao(criarFormula(), 1000, [
      criarMateria({ unidade: 'g', densidade: 0.9, custoPorUnidade: 0.5 }),
    ]);

    expect(calc.volumeConcentradoMl).toBe(200);
    expect(calc.itens[0].densidade).toBe(0.9);
    expect(calc.itens[0].quantidade).toBe(180); // 200 ml * 0,9 g/ml
    expect(calc.itens[0].custo).toBe(90); // 180 g * R$ 0,50
    expect(calc.custoTotal).toBe(90);
    expect(calc.custoPorMl).toBe(0.09);
  });

  it('PT-03 normaliza percentuais quando os itens nao somam 100%', () => {
    const formula = criarFormula({
      itens: [
        { materiaPrimaId: 'mp-a', percentual: 30 },
        { materiaPrimaId: 'mp-b', percentual: 30 },
      ],
    });

    const calc = calcularProducao(formula, 1000, [
      criarMateria({ id: 'mp-a', nome: 'Oleo A' }),
      criarMateria({ id: 'mp-b', nome: 'Oleo B' }),
    ]);

    expect(calc.volumeConcentradoMl).toBe(200);
    // 30/60 = 50% do concentrado para cada item => 100 ml cada
    expect(calc.itens.map((i) => i.quantidade)).toEqual([100, 100]);
    // O percentual original e preservado no resultado
    expect(calc.itens.map((i) => i.percentual)).toEqual([30, 30]);
  });

  it('PT-04 marca estoque insuficiente e lista os faltantes', () => {
    const calc = calcularProducao(criarFormula(), 1000, [
      criarMateria({ nome: 'Oleo A', estoqueAtual: 50 }),
    ]);

    expect(calc.itens[0].suficiente).toBe(false); // precisa 200, tem 50
    expect(calc.temEstoqueCompleto).toBe(false);
    expect(calc.faltantes).toEqual(['Oleo A']);
  });

  it('PT-05 soma o custo do alcool cadastrado como solvente', () => {
    const calc = calcularProducao(criarFormula(), 1000, [
      criarMateria(),
      criarMateria({
        id: 'mp-solvente',
        nome: 'Alcool 96',
        tipo: 'Solvente',
        unidade: 'ml',
        densidade: 1,
        estoqueAtual: 100000,
        custoPorUnidade: 0.02,
      }),
    ]);

    // Insumos: 200 ml * 0,10 = 20,00
    // Alcool: 780 ml * 0,02 = 15,60
    expect(calc.custoTotal).toBe(35.6);
    // Documenta o comportamento atual: custoPorMl arredondado a 2 casas
    expect(calc.custoPorMl).toBe(0.04); // r2(35,60 / 1000) = r2(0,0356)
  });

  it('PT-06 trata volume zero sem divisao por zero', () => {
    const calc = calcularProducao(criarFormula(), 0, [criarMateria()]);

    expect(calc.volumeConcentradoMl).toBe(0);
    expect(calc.volumeAlcoolMl).toBe(0);
    expect(calc.volumeAguaMl).toBe(0);
    expect(calc.itens[0].quantidade).toBe(0);
    expect(calc.custoTotal).toBe(0);
    expect(calc.custoPorMl).toBe(0);
    expect(calc.temEstoqueCompleto).toBe(true);
    expect(calc.faltantes).toEqual([]);
  });

  it('PT-07 arredonda concentrado e quantidade a 2 casas', () => {
    const calc = calcularProducao(
      criarFormula({
        percentualConcentrado: 33.333,
        percentualAlcool: 64.667,
        percentualAgua: 2,
      }),
      1000,
      [criarMateria({ unidade: 'g', densidade: 0.9 })],
    );

    expect(calc.volumeConcentradoMl).toBe(333.33); // r2(333,33)
    expect(calc.itens[0].quantidade).toBe(300); // r2(333,33 * 0,9) = r2(299,997)
  });
});

describe('producao - quantidade de frascos', () => {
  it('PT-08 calcula frascos com arredondamento para cima e guarda de tamanho', () => {
    expect(calcularFrascos(500, 100)).toBe(5);
    expect(calcularFrascos(500, 30)).toBe(17); // ceil(16,66...)
    expect(calcularFrascos(500, 0)).toBe(0);
    expect(calcularFrascos(500, -5)).toBe(0);
  });
});

describe('producao - embalagem', () => {
  it('PT-09 calcula embalagem com estoque suficiente', () => {
    const calc = calcularEmbalagem(
      [{ embalagem: criarEmbalagem(), quantidadePorFrasco: 1 }],
      5,
    );

    expect(calc.quantidadeFrascos).toBe(5);
    expect(calc.itens).toHaveLength(1);
    expect(calc.itens[0].quantidadeTotal).toBe(5);
    expect(calc.itens[0].custoTotal).toBe(10); // 5 * R$ 2,00
    expect(calc.itens[0].suficiente).toBe(true); // estoque 10 >= 5
    expect(calc.custoTotal).toBe(10);
    expect(calc.temEstoqueCompleto).toBe(true);
    expect(calc.faltantes).toEqual([]);
  });

  it('PT-10 sinaliza embalagem insuficiente', () => {
    const calc = calcularEmbalagem(
      [{ embalagem: criarEmbalagem({ estoqueAtual: 3 }), quantidadePorFrasco: 1 }],
      5,
    );

    expect(calc.itens[0].suficiente).toBe(false); // estoque 3 < 5
    expect(calc.temEstoqueCompleto).toBe(false);
    expect(calc.faltantes).toEqual(['Vidro 50ml']);
    // O custo ainda e calculado independentemente do estoque
    expect(calc.custoTotal).toBe(10);
  });

  it('PT-11 soma varias embalagens (2 vidros por frasco x 5 frascos)', () => {
    const calc = calcularEmbalagem(
      [
        {
          embalagem: criarEmbalagem({
            id: 'emb-vidro',
            nome: 'Vidro 50ml',
            custoUnitario: 2,
            estoqueAtual: 100,
          }),
          quantidadePorFrasco: 2,
        },
        {
          embalagem: criarEmbalagem({
            id: 'emb-tampa',
            nome: 'Tampa',
            tipo: 'Tampa',
            custoUnitario: 1,
            estoqueAtual: 100,
          }),
          quantidadePorFrasco: 1,
        },
      ],
      5,
    );

    expect(calc.itens[0].quantidadeTotal).toBe(10); // 2 x 5
    expect(calc.itens[0].custoTotal).toBe(20); // 10 * R$ 2,00
    expect(calc.itens[1].quantidadeTotal).toBe(5); // 1 x 5
    expect(calc.itens[1].custoTotal).toBe(5); // 5 * R$ 1,00
    expect(calc.custoTotal).toBe(25);
    expect(calc.temEstoqueCompleto).toBe(true);
  });
});

describe('producao - mapeamento de consumo', () => {
  it('PT-12 mapeia insumos e embalagens preservando os campos', () => {
    const calc = calcularProducao(criarFormula(), 1000, [criarMateria()]);
    const consumo = montarConsumo(calc);

    expect(consumo).toEqual([
      {
        materiaPrimaId: 'mp-a',
        nome: 'Oleo A',
        quantidade: 200,
        unidade: 'ml',
        custo: 20,
      },
    ]);

    const embalagemCalc = calcularEmbalagem(
      [{ embalagem: criarEmbalagem(), quantidadePorFrasco: 1 }],
      5,
    );
    const consumoEmbalagem = montarConsumoEmbalagem(embalagemCalc);

    expect(consumoEmbalagem).toEqual([
      {
        embalagemId: 'emb-vidro',
        nome: 'Vidro 50ml',
        quantidadePorFrasco: 1,
        quantidadeTotal: 5,
        custoUnitario: 2,
        custoTotal: 10,
      },
    ]);
  });
});

describe('producao - formatacao', () => {
  it('PT-13 formata moeda em BRL e quantidades', () => {
    // Normaliza espacos especiais (NBSP/NNBSP) usados pelo Intl.
    const textoMoeda = moeda(1234.5).replace(/[\u00A0\u202F]/g, ' ');
    expect(textoMoeda).toBe('R$ 1.234,50');

    expect(qtd(0.5, 'g')).toBe('0.50 g');
    expect(qtd(2.5, 'g')).toBe('2.5 g');
    expect(qtd(1, 'ml')).toBe('1.0 ml');
    expect(qtd(0, 'g')).toBe('0.00 g');
  });
});
