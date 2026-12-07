#!/usr/bin/env node
/**
 * Posts one JSON payload from standard input to the URL in IDEFACTORY_NOTIFY_URL, then exits.
 * A separate process lets the factory send while its own commands stay synchronous.
 * Exit 0: a 2xx status. Exit 3: any other status, including a redirect (never followed) or a
 * failed request. Exit 4: the request ran past the time limit.
 */
import http from 'node:http';
import https from 'node:https';

const target = new URL(process.env.IDEFACTORY_NOTIFY_URL);
const limitMs = Number(process.env.IDEFACTORY_NOTIFY_TIMEOUT_MS) || 5000;
const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));
process.stdin.on('end', () => {
  const body = Buffer.concat(chunks);
  const client = target.protocol === 'https:' ? https : http;
  const request = client.request(target, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': body.length },
    timeout: limitMs,
  }, (response) => {
    response.resume();
    response.on('end', () => process.exit(response.statusCode >= 200 && response.statusCode < 300 ? 0 : 3));
  });
  request.on('timeout', () => {
    request.destroy();
    process.exit(4);
  });
  request.on('error', () => process.exit(3));
  request.end(body);
});
