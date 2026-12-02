import fs from 'node:fs';
import path from 'node:path';

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const UTF16LE_BOM = Buffer.from([0xff, 0xfe]);

/**
 * Decode the bytes of a JSON input file. Windows PowerShell 5.1 writes a UTF-8
 * byte-order mark with `-Encoding UTF8` and UTF-16LE with a mark by default.
 * @param {Buffer} bytes
 * @returns {string}
 */
export function decodeJsonBytes(bytes) {
  if (bytes.subarray(0, UTF8_BOM.length).equals(UTF8_BOM)) {
    return bytes.subarray(UTF8_BOM.length).toString('utf8');
  }
  if (bytes.subarray(0, UTF16LE_BOM.length).equals(UTF16LE_BOM)) {
    return bytes.subarray(UTF16LE_BOM.length).toString('utf16le');
  }
  return bytes.toString('utf8');
}

/**
 * Read and parse a JSON input file named by a flag. A relative path resolves
 * from `cwd`. The file is never modified. A missing file, a read failure, or
 * invalid JSON throws the underlying error so the caller can word its own message.
 * @param {string} file
 * @param {{ cwd?: string }} [options]
 * @returns {unknown}
 */
export function readJsonFile(file, { cwd = process.cwd() } = {}) {
  return JSON.parse(decodeJsonBytes(fs.readFileSync(path.resolve(cwd, file))));
}
