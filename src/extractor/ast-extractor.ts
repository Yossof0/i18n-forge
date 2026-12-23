import {
  Node,
  Project,
  SyntaxKind,
  type ArrowFunction,
  type FunctionDeclaration,
  type FunctionExpression,
  type SourceFile,
} from 'ts-morph';
import type { ForgeConfig } from '../config.js';
import type { FlatDict } from '../utils/json.js';
import { KeyGenerator } from './key-generator.js';

export interface ExtractionEntry {
  file: string;
  key: string;
  text: string;
  kind: 'jsx-text' | 'jsx-attr';
}

export interface ExtractionReport {
  modifiedFiles: string[];
  extracted: ExtractionEntry[];
  dictionary: FlatDict;
}

type ComponentFn = FunctionDeclaration | ArrowFunction | FunctionExpression;

/** Filters out whitespace, numbers, symbols, URLs, and single-char icons */
function isTranslatableText(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  // Must contain at least one letter
  return /\p{L}/u.test(trimmed);
}

/** Finds the enclosing React component function for a given JSX node */
function findEnclosingComponent(node: Node): ComponentFn | undefined {
  let candidate: ComponentFn | undefined;
  for (const ancestor of node.getAncestors()) {
    if (
      Node.isFunctionDeclaration(ancestor) ||
      Node.isArrowFunction(ancestor) ||
      Node.isFunctionExpression(ancestor)
    ) {
      candidate = ancestor;
      // Stop at the first component-like function (PascalCase name or default export)
      if (isLikelyComponent(ancestor)) return ancestor;
    }
  }
  return candidate;
}

function isLikelyComponent(fn: ComponentFn): boolean {
  if (Node.isFunctionDeclaration(fn)) {
    const name = fn.getName();
    return Boolean((name && /^[A-Z]/.test(name)) || fn.isDefaultExport());
  }
  const parent = fn.getParent();
  if (Node.isVariableDeclaration(parent)) {
    return /^[A-Z]/.test(parent.getName());
  }
  return Node.isExportAssignment(parent);
}

function injectUseTranslationHook(fn: ComponentFn): void {
  const body = fn.getBody();
  if (!body) return;

  if (Node.isBlock(body)) {
    if (body.getText().includes('useTranslation(')) return;
    body.insertStatements(0, 'const { t } = useTranslation();');
    return;
  }

  // Convert concise arrow component `() => <div />` to block body
  if (Node.isArrowFunction(fn)) {
    const exprText = body.getText();
    body.replaceWithText(`{\n  const { t } = useTranslation();\n  return (${exprText});\n}`);
  }
}

function ensureTranslationImport(sourceFile: SourceFile, importFrom: string): void {
  const existing = sourceFile.getImportDeclaration(
    (decl) => decl.getModuleSpecifierValue() === importFrom
  );

  if (existing) {
    const hasHook = existing
      .getNamedImports()
      .some((spec) => spec.getName() === 'useTranslation');
    if (!hasHook) {
      existing.addNamedImport('useTranslation');
    }
    return;
  }

  sourceFile.addImportDeclaration({
    namedImports: ['useTranslation'],
    moduleSpecifier: importFrom,
  });
}

export async function extractStrings(
  config: ForgeConfig,
  existingDict: FlatDict
): Promise<ExtractionReport> {
  const project = new Project({ skipAddingFilesFromTsConfig: true });
  project.addSourceFilesAtPaths(config.include);

  const keyGen = new KeyGenerator(existingDict);
  const uiAttrs = new Set(config.uiAttributes);
  const extracted: ExtractionEntry[] = [];
  const modifiedFiles: string[] = [];

  for (const sourceFile of project.getSourceFiles()) {
    const filePath = sourceFile.getFilePath();
    const componentsNeedingHook = new Set<ComponentFn>();
    let fileChanged = false;

    // 1. Transform JSXText nodes (e.g., <h1>Sign In</h1>)
    for (const jsxText of sourceFile.getDescendantsOfKind(SyntaxKind.JsxText)) {
      if (jsxText.wasForgotten()) continue;
      const raw = jsxText.getText();
      if (!isTranslatableText(raw)) continue;

      const cleanText = raw.replace(/\s+/g, ' ').trim();
      const key = keyGen.getOrCreateKey(filePath, cleanText);

      const leading = raw.match(/^\s*/)?.[0] ?? '';
      const trailing = raw.match(/\s*$/)?.[0] ?? '';

      const component = findEnclosingComponent(jsxText);
      if (component) componentsNeedingHook.add(component);

      jsxText.replaceWithText(`${leading}{t('${key}')}${trailing}`);
      extracted.push({ file: filePath, key, text: cleanText, kind: 'jsx-text' });
      fileChanged = true;
    }

    // 2. Transform allowlisted JSXAttributes (e.g., placeholder="Email")
    for (const attr of sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)) {
      if (attr.wasForgotten()) continue;
      const attrName = attr.getNameNode().getText();
      if (!uiAttrs.has(attrName)) continue;

      const init = attr.getInitializer();
      if (!init) continue;

      let literalText: string | undefined;
      if (Node.isStringLiteral(init)) {
        literalText = init.getLiteralValue();
      } else if (Node.isJsxExpression(init)) {
        const expr = init.getExpression();
        if (expr && Node.isStringLiteral(expr)) {
          literalText = expr.getLiteralValue();
        }
      }

      if (!literalText || !isTranslatableText(literalText)) continue;

      const cleanText = literalText.replace(/\s+/g, ' ').trim();
      const key = keyGen.getOrCreateKey(filePath, cleanText);

      const component = findEnclosingComponent(attr);
      if (component) componentsNeedingHook.add(component);

      init.replaceWithText(`{t('${key}')}`);
      extracted.push({ file: filePath, key, text: cleanText, kind: 'jsx-attr' });
      fileChanged = true;
    }

    if (fileChanged) {
      for (const fn of componentsNeedingHook) {
        if (!fn.wasForgotten()) injectUseTranslationHook(fn);
      }
      ensureTranslationImport(sourceFile, config.i18nImportFrom);
      modifiedFiles.push(filePath);

      if (!config.dryRun) {
        await sourceFile.save();
      }
    }
  }

  return {
    modifiedFiles,
    extracted,
    dictionary: keyGen.getAll(),
  };
}