// @ts-nocheck: run by bun; native has no @types/node.
/**
 * Static accessibility lint over the app's JSX (the web app's QA bar: every
 * control has a role and a name). Uses the TypeScript parser, renders nothing.
 */
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const root = import.meta.dir;

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return path.endsWith('.tsx') && !path.includes('.test.') ? [path] : [];
  });
}

const TOUCHABLES = ['Pressable', 'TouchableOpacity', 'TouchableHighlight', 'TouchableWithoutFeedback'];

/** Text a screen reader would find inside: letters or digits, or anything computed. */
function hasWords(node: ts.Node): boolean {
  if (ts.isJsxText(node)) return /[A-Za-z0-9]/.test(node.text);
  if (ts.isJsxExpression(node) && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) return !!node.expression;
  if (ts.isJsxAttributes(node)) return false;
  return !!ts.forEachChild(node, child => hasWords(child) || undefined);
}

export function lint(source: string, file = 'x.tsx'): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const tag = node.tagName.getText(sf);
      const props = node.attributes.properties;
      const spread = props.some(ts.isJsxSpreadAttribute);
      const has = (name: string) => props.some(p => ts.isJsxAttribute(p) && p.name.getText(sf) === name);
      const at = `${file}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1} <${tag}>`;
      if (TOUCHABLES.includes(tag)) {
        if (!has('accessibilityRole')) out.push(`${at} has no accessibilityRole`);
        const children = ts.isJsxOpeningElement(node) ? node.parent.children : undefined;
        if (!has('accessibilityLabel') && !children?.some(hasWords)) out.push(`${at} has no name (add accessibilityLabel)`);
      }
      if ((tag === 'TextInput' || tag === 'Switch') && !has('accessibilityLabel') && !spread) out.push(`${at} has no accessibilityLabel`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

describe('accessibility lint', () => {
  test('catches unnamed and role-less controls', () => {
    expect(lint('<Pressable onPress={f}><Text>✕</Text></Pressable>')).toHaveLength(2);
    expect(lint('<TextInput value={v} />')).toHaveLength(1);
    expect(lint('<Pressable accessibilityRole="button"><Text>Go</Text></Pressable>')).toEqual([]);
  });

  test('every control in the app has a role and a name', () => {
    const problems = tsxFiles(root).flatMap(path => lint(readFileSync(path, 'utf8'), relative(root, path)));
    expect(problems).toEqual([]);
  });
});
