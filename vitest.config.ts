// ============================================================
// SILLAGE LAB - CONFIG DO VITEST
// Arquivo: vitest.config.ts (na RAIZ, fora de src)
// Testes da Fase 1: funcoes puras de src/data/producao.ts.
// Nao altera vite.config.ts nem o build de producao.
// ============================================================

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
