import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Test repositories must not inherit the developer's global git config. A global
// commit.gpgsign with an external signer adds seconds to every commit the fixtures make.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-gitconfig-'));
const file = path.join(dir, 'gitconfig');
fs.writeFileSync(file, '');
process.env.GIT_CONFIG_GLOBAL = file;
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
