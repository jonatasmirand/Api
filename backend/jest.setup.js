const { TextEncoder, TextDecoder } = require('util');

if (typeof global.TextEncoder === 'undefined') {
  global.TextEncoder = TextEncoder;
}
if (typeof global.TextDecoder === 'undefined') {
  global.TextDecoder = TextDecoder;
}

// Compatibilidade do Jest 25 com imports "node:*" usados por dependências recentes
jest.mock('node:buffer', () => require('buffer'), { virtual: true });
jest.mock('node:crypto', () => require('crypto'), { virtual: true });
jest.mock('node:events', () => require('events'), { virtual: true });
jest.mock('node:fs', () => require('fs'), { virtual: true });
jest.mock('node:fs/promises', () => require('fs').promises, { virtual: true });
jest.mock('node:http', () => require('http'), { virtual: true });
jest.mock('node:https', () => require('https'), { virtual: true });
jest.mock('node:net', () => require('net'), { virtual: true });
jest.mock('node:os', () => require('os'), { virtual: true });
jest.mock('node:path', () => require('path'), { virtual: true });
jest.mock('node:process', () => require('process'), { virtual: true });
jest.mock('node:stream', () => require('stream'), { virtual: true });
jest.mock('node:timers', () => require('timers'), { virtual: true });
jest.mock('node:url', () => require('url'), { virtual: true });
jest.mock('node:util', () => require('util'), { virtual: true });

// Compatibilidade do Jest 25 com uuid v14 (ESM-only) usando crypto.randomUUID nativo do Node
jest.mock('uuid', () => ({ v4: () => require('crypto').randomUUID() }), { virtual: true });
jest.mock('puppeteer', () => ({ launch: jest.fn() }));
