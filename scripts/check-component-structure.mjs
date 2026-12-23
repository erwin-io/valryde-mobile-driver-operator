import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const app = fileURLToPath(new URL('../src/app/', import.meta.url));
const within = (parent, file) => {
  const rel = relative(parent, file);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
};
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const file = resolve(dir, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
});
const problems = [];
let components = 0;
for (const file of walk(app).filter(file => file.endsWith('.ts') && !file.endsWith('.spec.ts') && !file.endsWith('.test.ts'))) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const aliases = new Set();
  const namespaces = new Set();
  for (const node of source.statements) {
    if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== '@angular/core') continue;
    const bindings = node.importClause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const item of bindings.elements) if ((item.propertyName ?? item.name).text === 'Component') aliases.add(item.name.text);
    }
  }
  const isComponent = expression =>
    (ts.isIdentifier(expression) && aliases.has(expression.text)) ||
    (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression) && namespaces.has(expression.expression.text) && expression.name.text === 'Component');
  const error = message => problems.push(relative(app, file) + ': ' + message);
  const checkResource = (value, kind, extension) => {
    if (!value || !ts.isStringLiteralLike(value) || isAbsolute(value.text)) return error(kind + ' must be a relative external ' + extension + ' resource');
    const resource = resolve(dirname(file), value.text);
    if (!within(app, resource) || extname(resource) !== extension || !existsSync(resource) || !statSync(resource).isFile()) return error(kind + ' resource missing or invalid: ' + value.text);
    const local = dirname(resource) === dirname(file);
    const shared = kind !== 'templateUrl' && within(resolve(app, 'shared/styles'), resource);
    if (!local && !shared) error(kind + ' must be colocated, or a style from shared/styles');
    if (kind === 'templateUrl' && basename(resource, extension) !== basename(file, '.ts')) error('template basename must match component');
  };
  function visit(node) {
    if (ts.isClassDeclaration(node)) {
      for (const decorator of ts.getDecorators(node) ?? []) {
        const call = decorator.expression;
        if (!ts.isCallExpression(call) || !isComponent(call.expression)) continue;
        components++;
        const metadata = call.arguments[0];
        if (!metadata || !ts.isObjectLiteralExpression(metadata)) { error('Component metadata must be an object literal'); continue; }
        const properties = new Map(metadata.properties.filter(prop => ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)).map(prop => [prop.name.getText(source).replace(/^['"]|['"]$/g, ''), ts.isPropertyAssignment(prop) ? prop.initializer : prop.name]));
        if (properties.has('template') || properties.has('styles')) error('Inline template/styles are forbidden in application components');
        checkResource(properties.get('templateUrl'), 'templateUrl', '.html');
        if (properties.has('styleUrl')) checkResource(properties.get('styleUrl'), 'styleUrl', '.scss');
        if (properties.has('styleUrls')) {
          const urls = properties.get('styleUrls');
          if (!ts.isArrayLiteralExpression(urls)) error('styleUrls must be an array of relative style files');
          else for (const url of urls.elements) checkResource(url, 'styleUrls', '.scss');
        }
        if (basename(file) !== 'app.component.ts' && basename(dirname(file)) !== basename(file, '.ts').replace(/\.(page|component)$/, '')) error('Component must have its own matching folder');
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (components === 0) problems.push('No application components found');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Component structure verified: ' + components + ' external templates; styles external or shared.');
}
