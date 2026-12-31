// localRequest.cjs — a JSON request to a service Parallx runs on 127.0.0.1.
'use strict';
const http = require('http');

/**
 * Ask a service of ours on this computer (the document reader) and read its JSON answer.
 * @param {number} port
 * @param {'GET' | 'POST'} method
 * @param {string} endpoint — e.g. '/health'
 * @param {object} [body]
 * @param {number} [timeout]
 * @returns {Promise<any>}
 */
function localRequest(port, method, endpoint, body, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;

    const options = {
      hostname: '127.0.0.1',
      port,
      path: endpoint,
      method,
      timeout,
      headers: {
        'Content-Type': 'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    };

    const req = http.request(options, (res) => {
      let responseData = '';
      res.on('data', (chunk) => { responseData += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(responseData));
        } catch {
          resolve(responseData);
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Request to ${endpoint} timed out after ${timeout}ms`));
    });

    if (data) req.write(data);
    req.end();
  });
}

module.exports = { localRequest };
