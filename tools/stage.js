'use strict';
// Small helpers for tests / the bench: copy a tree without .git, node_modules, dist, __pycache__ (nothing else is touched).
const fs = require('fs');
const path = require('path');
function copyTree(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    fs.readdirSync(src).forEach((n) => {
        if (n === '.git' || n === 'node_modules' || n === '__pycache__' || n === 'dist') return;
        const s = path.join(src, n), d = path.join(dst, n);
        if (fs.statSync(s).isDirectory()) copyTree(s, d); else fs.copyFileSync(s, d);
    });
}
module.exports = { copyTree };
