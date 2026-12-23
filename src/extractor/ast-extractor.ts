import {
  Node,
  Project,
  SyntaxKind,
  type ArrowFunction,
  type CallExpression,
  type FunctionDeclaration,
  type FunctionExpression,
  type ObjectLiteralExpression,
  type SourceFile,
  type TemplateExpression,
} from "ts-morph";
import type { ForgeConfig } from "../config.js";
import type { FlatDict } from "../utils/json.js";
import { KeyGenerator } from "./key-generator.js";

export type ExtractionKind =
  | "jsx-text"
  | "jsx-attr"
  | "jsx-expr"
  | "call-arg"
  | "object-prop";

export interface ExtractionEntry {
  file: string;
  key: string;
  text: string;
  kind: ExtractionKind;
}

export interface ExtractionReport {
  modifiedFiles: string[];
  extracted: ExtractionEntry[];
  dictionary: FlatDict;
}

type ComponentFn = FunctionDeclaration | ArrowFunction | FunctionExpression;

interface InterpolationEntry {
  key: string;
  expression: string;
}

interface ExtractedLiteral {
  text: string;
  interpolations: InterpolationEntry[];
}

const JS_RESERVED = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger", "default",
  "delete", "do", "else", "enum", "export", "extends", "false", "finally", "for",
  "function", "if", "import", "in", "instanceof", "new", "null", "return", "super",
  "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with",
  "yield", "let", "static", "implements", "interface", "package", "private",
  "protected", "public", "await",
]);

const IGNORED_CALL_PREFIXES = ["console.", "logger.", "log."];

const TOAST_OBJECT_PROPS = new Set([
  "description",
  "title",
  "label",
  "loading",
  "success",
  "error",
  "message",
]);

/** Maps validation method names to the argument index that holds the error message. */
const VALIDATION_MESSAGE_ARG_INDEX: Record<string, number> = {
  // Arg 0: message string or { message }
  email: 0,
  url: 0,
  uuid: 0,
  cuid: 0,
  cuid2: 0,
  ulid: 0,
  ip: 0,
  emoji: 0,
  datetime: 0,
  nonempty: 0,
  required: 0,
  positive: 0,
  nonnegative: 0,
  negative: 0,
  nonpositive: 0,
  int: 0,
  integer: 0,
  finite: 0,
  safe: 0,
  lowercase: 0,
  uppercase: 0,
  defined: 0,
  // Arg 1: constraint/pattern at arg 0, message at arg 1
  min: 1,
  max: 1,
  length: 1,
  minLength: 1,
  maxLength: 1,
  size: 1,
  regex: 1,
  matches: 1,
  includes: 1,
  startsWith: 1,
  endsWith: 1,
  multipleOf: 1,
  gt: 1,
  gte: 1,
  lt: 1,
  lte: 1,
  lessThan: 1,
  moreThan: 1,
  oneOf: 1,
  notOneOf: 1,
  refine: 1,
};

const VALIDATION_MESSAGE_PROPS = new Set([
  "message",
  "required_error",
  "invalid_type_error",
]);

const VALIDATION_ROOT_NAMES = new Set(["z", "yup", "Yup"]);

/** Filters out whitespace, numbers, symbols, URLs, emails, paths, and error codes. */
function isTranslatableText(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2) return false;
  if (/^(https?|mailto|tel):/i.test(trimmed)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
  if (/^[./]{1,2}\//.test(trimmed) && !/\s/.test(trimmed)) return false;
  if (/^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(trimmed)) return false;

  // Strip {{placeholders}} before checking for translatable letters
  const staticOnly = trimmed.replace(/\{\{[^}]+\}\}/g, "");
  return /\p{L}/u.test(staticOnly);
}

function isValidShorthandIdentifier(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) && !JS_RESERVED.has(name);
}

function derivePlaceholderName(expr: Node): string {
  if (Node.isIdentifier(expr)) return expr.getText();
  if (Node.isPropertyAccessExpression(expr)) return expr.getName();
  if (Node.isParenthesizedExpression(expr)) {
    return derivePlaceholderName(expr.getExpression());
  }
  if (Node.isNonNullExpression(expr) || Node.isAsExpression(expr)) {
    return derivePlaceholderName(expr.getExpression());
  }
  return "value";
}

function parseTemplateExpression(expr: TemplateExpression): ExtractedLiteral {
  let raw = expr.getHead().getLiteralText();
  const interpolations: InterpolationEntry[] = [];
  const usedKeys = new Set<string>();
  const exprToKey = new Map<string, string>();

  for (const span of expr.getTemplateSpans()) {
    const spanExpr = span.getExpression();
    const exprText = spanExpr.getText().trim();

    let key = exprToKey.get(exprText);
    if (!key) {
      const base = derivePlaceholderName(spanExpr);
      key = base;
      let counter = 2;
      while (usedKeys.has(key)) {
        key = `${base}_${counter++}`;
      }
      usedKeys.add(key);
      exprToKey.set(exprText, key);
      interpolations.push({ key, expression: exprText });
    }

    raw += `{{${key}}}${span.getLiteral().getLiteralText()}`;
  }

  return {
    text: raw.replace(/\s+/g, " ").trim(),
    interpolations,
  };
}

function extractStringOrTemplate(node: Node): ExtractedLiteral | undefined {
  if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
    const text = node.getLiteralText().replace(/\s+/g, " ").trim();
    if (!isTranslatableText(text)) return undefined;
    return { text, interpolations: [] };
  }
  if (Node.isTemplateExpression(node)) {
    const parsed = parseTemplateExpression(node);
    if (!isTranslatableText(parsed.text)) return undefined;
    return parsed;
  }
  return undefined;
}

function formatTCall(key: string, interpolations: InterpolationEntry[]): string {
  if (interpolations.length === 0) return `t('${key}')`;
  const props = interpolations.map(({ key: name, expression }) =>
    name === expression && isValidShorthandIdentifier(name)
      ? name
      : `${name}: ${expression}`
  );
  return `t('${key}', { ${props.join(", ")} })`;
}

function getRootCalleeText(expr: Node): string {
  return expr.getText().replace(/^(?:window|globalThis)\./, "");
}

function getChainRootName(callExpr: CallExpression): string | undefined {
  let current: Node = callExpr.getExpression();
  while (Node.isPropertyAccessExpression(current) || Node.isCallExpression(current)) {
    current = current.getExpression();
  }
  return Node.isIdentifier(current) ? current.getText() : undefined;
}

function isInsideIgnoredContext(node: Node): boolean {
  for (const ancestor of node.getAncestors()) {
    if (Node.isNewExpression(ancestor)) {
      if (/Error$/.test(ancestor.getExpression().getText())) return true;
    }
    if (Node.isCallExpression(ancestor)) {
      const callee = getRootCalleeText(ancestor.getExpression());
      if (
        callee === "t" ||
        callee.endsWith(".t") ||
        IGNORED_CALL_PREFIXES.some((prefix) => callee.startsWith(prefix)) ||
        callee === "describe" ||
        callee === "it" ||
        callee === "test" ||
        callee.startsWith("expect(")
      ) {
        return true;
      }
    }
  }
  return false;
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

/**
 * Finds the enclosing React component in .tsx/.jsx files.
 * Returns undefined for non-JSX .ts files (or plain helpers when allowFallback is false).
 */
function findEnclosingComponent(
  node: Node,
  isTsx: boolean,
  allowFallback: boolean
): ComponentFn | undefined {
  if (!isTsx) return undefined;

  let candidate: ComponentFn | undefined;
  for (const ancestor of node.getAncestors()) {
    if (
      Node.isFunctionDeclaration(ancestor) ||
      Node.isArrowFunction(ancestor) ||
      Node.isFunctionExpression(ancestor)
    ) {
      candidate = ancestor;
      if (isLikelyComponent(ancestor)) return ancestor;
    }
  }
  return allowFallback ? candidate : undefined;
}

function injectUseTranslationHook(fn: ComponentFn): void {
  const body = fn.getBody();
  if (!body) return;

  if (Node.isBlock(body)) {
    if (body.getText().includes("useTranslation(")) return;
    body.insertStatements(0, "const { t } = useTranslation();");
    return;
  }

  // Convert concise arrow component `() => <div />` to block body
  if (Node.isArrowFunction(fn)) {
    const exprText = body.getText();
    body.replaceWithText(
      `{\n  const { t } = useTranslation();\n  return (${exprText});\n}`
    );
  }
}

function ensureTranslationImport(sourceFile: SourceFile, importFrom: string): void {
  const existing = sourceFile.getImportDeclaration(
    (decl) => !decl.isTypeOnly() && decl.getModuleSpecifierValue() === importFrom
  );

  if (existing) {
    const hasHook = existing
      .getNamedImports()
      .some((spec) => spec.getName() === "useTranslation");
    if (!hasHook) {
      existing.addNamedImport("useTranslation");
    }
    return;
  }

  sourceFile.addImportDeclaration({
    namedImports: ["useTranslation"],
    moduleSpecifier: importFrom,
  });
}

function ensureStandaloneTImport(sourceFile: SourceFile, importFrom: string): void {
  for (const decl of sourceFile.getImportDeclarations()) {
    if (decl.isTypeOnly()) continue;
    if (decl.getDefaultImport()?.getText() === "t") return;
    const hasNamedT = decl.getNamedImports().some((spec) => {
      const localName = spec.getAliasNode()?.getText() ?? spec.getName();
      return localName === "t";
    });
    if (hasNamedT) return;
  }

  const existing = sourceFile.getImportDeclaration(
    (decl) => !decl.isTypeOnly() && decl.getModuleSpecifierValue() === importFrom
  );

  if (existing) {
    existing.addNamedImport("t");
    return;
  }

  sourceFile.addImportDeclaration({
    namedImports: ["t"],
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
  const uiCallFunctions = new Set(config.uiCallFunctions);
  const extracted: ExtractionEntry[] = [];
  const modifiedFiles: string[] = [];

  for (const sourceFile of project.getSourceFiles()) {
    const filePath = sourceFile.getFilePath();
    const ext = sourceFile.getExtension().toLowerCase();
    const isTsx = ext === ".tsx" || ext === ".jsx";

    const componentsNeedingHook = new Set<ComponentFn>();
    let needsStandaloneT = false;
    let fileChanged = false;

    const recordBinding = (node: Node, allowFallback: boolean): void => {
      const component = findEnclosingComponent(node, isTsx, allowFallback);
      if (component) {
        componentsNeedingHook.add(component);
      } else {
        needsStandaloneT = true;
      }
    };

    const transformLiteralNode = (
      node: Node,
      kind: ExtractionKind,
      allowFallback: boolean
    ): boolean => {
      if (node.wasForgotten() || isInsideIgnoredContext(node)) return false;
      const literal = extractStringOrTemplate(node);
      if (!literal) return false;

      const key = keyGen.getOrCreateKey(filePath, literal.text);
      recordBinding(node, allowFallback);
      node.replaceWithText(formatTCall(key, literal.interpolations));
      extracted.push({ file: filePath, key, text: literal.text, kind });
      fileChanged = true;
      return true;
    };

    const transformObjectProps = (
      obj: ObjectLiteralExpression,
      allowedProps: Set<string>,
      allowArrowReturn: boolean
    ): void => {
      for (const prop of obj.getProperties()) {
        if (!Node.isPropertyAssignment(prop) || prop.wasForgotten()) continue;
        const propName = prop.getNameNode().getText().replace(/^['"]|['"]$/g, "");
        if (!allowedProps.has(propName)) continue;

        const init = prop.getInitializer();
        if (!init || init.wasForgotten()) continue;

        if (allowArrowReturn && Node.isArrowFunction(init)) {
          const body = init.getBody();
          if (!Node.isBlock(body)) {
            transformLiteralNode(body, "object-prop", false);
          }
          continue;
        }
        transformLiteralNode(init, "object-prop", false);
      }
    };

    // 1. Transform JSXText nodes (e.g., <h1>Sign In</h1>)
    for (const jsxText of sourceFile.getDescendantsOfKind(SyntaxKind.JsxText)) {
      if (jsxText.wasForgotten()) continue;
      const raw = jsxText.getText();
      if (!isTranslatableText(raw)) continue;

      const cleanText = raw.replace(/\s+/g, " ").trim();
      const key = keyGen.getOrCreateKey(filePath, cleanText);

      const leading = raw.match(/^\s*/)?.[0] ?? "";
      const trailing = raw.match(/\s*$/)?.[0] ?? "";

      recordBinding(jsxText, true);
      jsxText.replaceWithText(`${leading}{t('${key}')}${trailing}`);
      extracted.push({ file: filePath, key, text: cleanText, kind: "jsx-text" });
      fileChanged = true;
    }

    // 2. Transform allowlisted JSXAttributes (string literals and template literals)
    for (const attr of sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)) {
      if (attr.wasForgotten()) continue;
      const attrName = attr.getNameNode().getText();
      if (!uiAttrs.has(attrName)) continue;

      const init = attr.getInitializer();
      if (!init) continue;

      const target = Node.isJsxExpression(init) ? init.getExpression() : init;
      if (!target) continue;

      const literal = extractStringOrTemplate(target);
      if (!literal) continue;

      const key = keyGen.getOrCreateKey(filePath, literal.text);
      recordBinding(attr, true);
      init.replaceWithText(`{${formatTCall(key, literal.interpolations)}}`);
      extracted.push({ file: filePath, key, text: literal.text, kind: "jsx-attr" });
      fileChanged = true;
    }

    // 3. Transform direct JSX child expressions (e.g., <p>{`Hello, ${name}!`}</p>)
    for (const jsxExpr of sourceFile.getDescendantsOfKind(SyntaxKind.JsxExpression)) {
      if (jsxExpr.wasForgotten()) continue;
      if (Node.isJsxAttribute(jsxExpr.getParent())) continue;
      const expr = jsxExpr.getExpression();
      if (!expr) continue;
      transformLiteralNode(expr, "jsx-expr", true);
    }

    // 4. Transform UI toast/dialog calls and validation method messages
    for (const callExpr of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      if (callExpr.wasForgotten() || isInsideIgnoredContext(callExpr)) continue;

      const calleeExpr = callExpr.getExpression();
      const normalizedCallee = getRootCalleeText(calleeExpr);
      const args = callExpr.getArguments();

      if (normalizedCallee === "toast.promise") {
        const optsArg = args[1];
        if (optsArg && Node.isObjectLiteralExpression(optsArg)) {
          transformObjectProps(optsArg, TOAST_OBJECT_PROPS, true);
        }
        continue;
      }

      if (uiCallFunctions.has(normalizedCallee)) {
        const firstArg = args[0];
        if (firstArg) {
          transformLiteralNode(firstArg, "call-arg", false);
        }
        const optsArg = args[1];
        if (optsArg && !optsArg.wasForgotten() && Node.isObjectLiteralExpression(optsArg)) {
          transformObjectProps(optsArg, TOAST_OBJECT_PROPS, false);
        }
        continue;
      }

      if (Node.isPropertyAccessExpression(calleeExpr) || Node.isIdentifier(calleeExpr)) {
        const methodName = Node.isPropertyAccessExpression(calleeExpr)
          ? calleeExpr.getName()
          : calleeExpr.getText();
        if (Object.hasOwn(VALIDATION_MESSAGE_ARG_INDEX, methodName)) {
          const argIndex = VALIDATION_MESSAGE_ARG_INDEX[methodName];
          const targetArg = args[argIndex];
          if (targetArg) {
            transformLiteralNode(targetArg, "call-arg", false);
          }
        }
      }
    }

    // 5. Transform validation message object properties (e.g. { message, required_error, Zod v4 error })
    for (const prop of sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAssignment)) {
      if (prop.wasForgotten() || isInsideIgnoredContext(prop)) continue;
      const propName = prop.getNameNode().getText().replace(/^['"]|['"]$/g, "");
      const init = prop.getInitializer();
      if (!init || init.wasForgotten()) continue;

      if (VALIDATION_MESSAGE_PROPS.has(propName)) {
        transformLiteralNode(init, "object-prop", false);
        continue;
      }

      if (propName === "error") {
        const obj = prop.getParent();
        const call = obj?.getParent();
        if (Node.isCallExpression(call)) {
          const root = getChainRootName(call);
          if (root && VALIDATION_ROOT_NAMES.has(root)) {
            transformLiteralNode(init, "object-prop", false);
          }
        }
      }
    }

    if (fileChanged) {
      for (const fn of componentsNeedingHook) {
        if (!fn.wasForgotten()) injectUseTranslationHook(fn);
      }
      if (componentsNeedingHook.size > 0) {
        ensureTranslationImport(sourceFile, config.i18nImportFrom);
      }
      if (needsStandaloneT) {
        ensureStandaloneTImport(sourceFile, config.i18nTImportFrom);
      }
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