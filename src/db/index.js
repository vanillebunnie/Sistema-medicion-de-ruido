'use strict';

const usarMock = process.env.USE_MOCK_DB === 'true';

// Carga condicional para evitar inicializar pg.Pool cuando el modo MOCK esta activo
const repo = usarMock ? require('./mockRepo') : require('./pgRepo');

module.exports = repo;
