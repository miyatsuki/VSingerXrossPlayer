import { readFileSync } from 'node:fs';
import ts from 'typescript-legacy';

export function moduleUrl(file, imports = {}) {
  const source = readFileSync(file, 'utf8');
  let { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  for (const [specifier, url] of Object.entries(imports)) {
    outputText = outputText.replace(`from '${specifier}'`, `from '${url}'`);
  }
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
}
