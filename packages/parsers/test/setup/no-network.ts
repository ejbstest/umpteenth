/**
 * Replaces every network API with a stub that records the attempt and throws.
 * Parser tests must leave `networkAttempts` empty (asserted in no-network.test.ts and after each test).
 */
import { afterEach, expect } from 'vitest';

export const networkAttempts: string[] = [];

function block(name: string) {
  return function blocked(...args: unknown[]): never {
    networkAttempts.push(`${name}(${String(args[0] ?? '')})`);
    throw new Error(`Network access is not allowed in the parsers package: ${name}`);
  };
}

const g = globalThis as Record<string, unknown>;
g.fetch = block('fetch');
g.XMLHttpRequest = class {
  constructor() {
    block('XMLHttpRequest')();
  }
};
g.WebSocket = class {
  constructor(url: string) {
    block('WebSocket')(url);
  }
};
g.EventSource = class {
  constructor(url: string) {
    block('EventSource')(url);
  }
};
if (typeof navigator !== 'undefined') {
  try {
    Object.defineProperty(navigator, 'sendBeacon', { value: block('sendBeacon'), configurable: true });
  } catch {
    /* navigator may be frozen in some runtimes */
  }
}

// Node's own network modules, in case a dependency reaches for them.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns';
for (const [mod, name] of [
  [http, 'http'],
  [https, 'https'],
] as const) {
  (mod as unknown as Record<string, unknown>).request = block(`${name}.request`);
  (mod as unknown as Record<string, unknown>).get = block(`${name}.get`);
}
(net as unknown as Record<string, unknown>).connect = block('net.connect');
(net as unknown as Record<string, unknown>).createConnection = block('net.createConnection');
(dns as unknown as Record<string, unknown>).lookup = block('dns.lookup');

afterEach(() => {
  expect(networkAttempts, 'parser code attempted network access').toEqual([]);
});
