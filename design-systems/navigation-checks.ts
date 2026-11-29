/**
 * What the tests of both design systems ask of a built site's page changes
 * (see ./navigation): read from the stylesheet and the pages as written, the
 * way a browser would meet them.
 */
import { SPECULATION_TAG } from "./navigation";

interface Rule {
  prelude: string;
  body: string;
}

/** A stylesheet's rules at its top level: what stands before each outermost pair of braces, and what is inside. */
export function topLevelRules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  let depth = 0;
  let start = 0;
  let open = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      if (depth === 0) open = i;
      depth++;
    } else if (text[i] === "}") {
      depth--;
      if (depth < 0) throw new Error("The stylesheet closes a rule it never opened.");
      if (depth === 0) {
        rules.push({ prelude: text.slice(start, open).trim(), body: text.slice(open + 1, i) });
        start = i + 1;
      }
    }
  }
  if (depth !== 0) throw new Error("The stylesheet leaves a rule open.");
  return rules;
}

const MOTION_ALLOWED = /^@media\s*\(prefers-reduced-motion:\s*no-preference\)$/;

/**
 * Everything a stylesheet says about page transitions, and whether all of it is inside
 * `@media (prefers-reduced-motion: no-preference)`: a visitor who asked for less motion gets none of it.
 */
export function pageTransitions(css: string): { inside: string; outside: string } {
  const about = (rule: Rule) => /view-transition/.test(rule.prelude + rule.body);
  const rules = topLevelRules(css).filter(about);
  return {
    inside: rules.filter((rule) => MOTION_ALLOWED.test(rule.prelude)).map((rule) => rule.body).join("\n"),
    outside: rules.filter((rule) => !MOTION_ALLOWED.test(rule.prelude)).map((rule) => `${rule.prelude}{${rule.body}}`).join("\n"),
  };
}

/** Each `view-transition-name` a stylesheet gives, with the classes it gives it to. Only plain class selectors are allowed, so they can be counted. */
export function transitionNames(css: string): Record<string, string[]> {
  const names: Record<string, string[]> = {};
  for (const match of pageTransitions(css).inside.matchAll(/([^{}]+)\{[^{}]*view-transition-name:\s*([\w-]+)/g)) {
    const selectors = match[1].split(",").map((selector) => selector.trim());
    for (const selector of selectors) {
      if (!/^\.[\w-]+$/.test(selector)) throw new Error(`A transition name is given by ${selector}, which is not one plain class.`);
      (names[match[2]] ??= []).push(selector.slice(1));
    }
  }
  return names;
}

/** How many elements of a page carry one of the classes. */
export function elementsWith(html: string, classes: string[]): number {
  return [...html.matchAll(/\sclass="([^"]*)"/g)].filter((match) => match[1].split(/\s+/).some((name) => classes.includes(name))).length;
}

/** The page's speculation rules as the browser parses them, or a reason why it cannot. The block must be in the head, once. */
export function speculationRulesOf(html: string): unknown {
  const head = html.slice(0, html.indexOf("</head>"));
  const blocks = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ?? [];
  const own = blocks.filter((block) => block.startsWith('<script type="speculationrules">'));
  if (own.length !== 1) throw new Error(`The page has ${own.length} speculation rules blocks; it needs one.`);
  if (!head.includes(own[0])) throw new Error("The speculation rules are not in the head.");
  if (own[0] !== SPECULATION_TAG) throw new Error("The speculation rules are not the ones ./navigation writes.");
  return JSON.parse(own[0].slice(own[0].indexOf(">") + 1, own[0].lastIndexOf("<")));
}
