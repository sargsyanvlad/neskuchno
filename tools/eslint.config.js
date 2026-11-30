'use strict';
// Node 8.16.2 (the head unit) syntax gate: ecmaVersion 2017 rejects optional chaining, ??, object spread / rest,
// catch without a binding, async iteration and every other newer syntax at parse time. A few rules catch typos.
const globals = {
    require: 'readonly', module: 'writable', exports: 'writable', process: 'readonly', Buffer: 'readonly', console: 'readonly',
    __dirname: 'readonly', __filename: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly',
    clearInterval: 'readonly', setImmediate: 'readonly', clearImmediate: 'readonly', Promise: 'readonly', global: 'readonly',
};
module.exports = [{
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2017, sourceType: 'script', globals: globals },
    rules: {
        'no-undef': 'error', 'no-dupe-keys': 'error', 'no-dupe-class-members': 'error', 'no-redeclare': ['error', { builtinGlobals: false }], 'no-const-assign': 'error',
        'no-unreachable': 'error', 'no-func-assign': 'error', 'no-self-assign': 'error', 'no-dupe-args': 'error', 'no-unsafe-finally': 'error',
        'no-invalid-regexp': 'error', 'no-this-before-super': 'error', 'constructor-super': 'error', 'no-class-assign': 'error',
        'valid-typeof': 'error', 'use-isnan': 'error', 'no-cond-assign': ['error', 'except-parens'],
    },
}];
