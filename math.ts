// The project's statements as LaTeX math: how a name and a symbol are
// written (what's shared with the Typst plugin, reading them and their
// display, is @aufbau/vienna-project's `cited` and `display`); and text
// (a theorem's `--|` comment) as LaTeX text.
//
// A document's math fonts are mostly the old ones, which have no character
// for `⊢`: a symbol is written as its command (the kernel's, amsmath's or
// amssymb's, which vienna.sty loads). One there's no command for is
// `\viennachar`'s (cite.ts): the character, if the text font has it, else
// its code, so that nothing is left out unsaid.

import { isWord, type MathStyle } from "@aufbau/vienna-project/display";

/** Symbols' commands, each with the symbols it's for. */
const COMMANDS: Array<[string, string]> = [
  // Logic.
  ["lnot", "¬"],
  ["land", "∧"],
  ["lor", "∨"],
  ["forall", "∀"],
  ["exists", "∃"],
  ["nexists", "∄"],
  ["vdash", "⊢"],
  ["dashv", "⊣"],
  ["vDash", "⊨"],
  ["Vdash", "⊩"],
  ["Vvdash", "⊪"],
  ["nvdash", "⊬"],
  ["nvDash", "⊭"],
  ["nVdash", "⊮"],
  ["nVDash", "⊯"],
  ["top", "⊤"],
  ["bot", "⊥"],
  ["perp", "⟂"],
  ["therefore", "∴"],
  ["because", "∵"],
  ["curlywedge", "⋏"],
  ["curlyvee", "⋎"],
  ["veebar", "⊻"],
  ["barwedge", "⊼"],
  ["bigwedge", "⋀"],
  ["bigvee", "⋁"],
  ["Box", "□◻"],
  ["Diamond", "◇"],
  ["lozenge", "◊"],
  ["blacksquare", "■∎◼"],
  ["blacklozenge", "◆⧫"],
  // Arrows.
  ["rightarrow", "→"],
  ["leftarrow", "←"],
  ["leftrightarrow", "↔"],
  ["uparrow", "↑"],
  ["downarrow", "↓"],
  ["updownarrow", "↕"],
  ["Rightarrow", "⇒"],
  ["Leftarrow", "⇐"],
  ["Leftrightarrow", "⇔"],
  ["Uparrow", "⇑"],
  ["Downarrow", "⇓"],
  ["longrightarrow", "⟶"],
  ["longleftarrow", "⟵"],
  ["longleftrightarrow", "⟷"],
  ["Longrightarrow", "⟹"],
  ["Longleftarrow", "⟸"],
  ["Longleftrightarrow", "⟺"],
  ["mapsto", "↦"],
  ["longmapsto", "⟼"],
  ["hookrightarrow", "↪"],
  ["hookleftarrow", "↩"],
  ["twoheadrightarrow", "↠"],
  ["rightarrowtail", "↣"],
  ["rightsquigarrow", "⇝⇾⟿"],
  ["leadsto", "↝"],
  ["leftrightsquigarrow", "↭"],
  ["multimap", "⊸"],
  ["nearrow", "↗"],
  ["searrow", "↘"],
  ["swarrow", "↙"],
  ["nwarrow", "↖"],
  ["upharpoonright", "↾"],
  ["downharpoonright", "⇂"],
  ["rightharpoonup", "⇀"],
  ["rightharpoondown", "⇁"],
  ["rightleftharpoons", "⇌"],
  ["Rrightarrow", "⇛"],
  ["Lleftarrow", "⇚"],
  ["nrightarrow", "↛"],
  ["nRightarrow", "⇏"],
  ["nleftrightarrow", "↮"],
  ["nLeftrightarrow", "⇎"],
  ["rightrightarrows", "⇉"],
  ["rightleftarrows", "⇄"],
  // Sets.
  ["in", "∈"],
  ["notin", "∉"],
  ["ni", "∋"],
  ["subset", "⊂"],
  ["supset", "⊃"],
  ["subseteq", "⊆"],
  ["supseteq", "⊇"],
  ["subsetneq", "⊊"],
  ["supsetneq", "⊋"],
  ["nsubseteq", "⊈"],
  ["nsupseteq", "⊉"],
  ["cap", "∩"],
  ["cup", "∪"],
  ["bigcap", "⋂"],
  ["bigcup", "⋃"],
  ["uplus", "⊎"],
  ["sqcup", "⊔"],
  ["sqcap", "⊓"],
  ["sqsubseteq", "⊑"],
  ["sqsupseteq", "⊒"],
  ["sqsubset", "⊏"],
  ["sqsupset", "⊐"],
  ["setminus", "∖"],
  ["varnothing", "∅"],
  ["complement", "∁"],
  ["aleph", "ℵ"],
  ["beth", "ℶ"],
  ["wp", "℘"],
  // Relations.
  ["neq", "≠"],
  ["leq", "≤"],
  ["geq", "≥"],
  ["leqslant", "⩽"],
  ["geqslant", "⩾"],
  ["nleq", "≰"],
  ["ngeq", "≱"],
  ["nless", "≮"],
  ["ngtr", "≯"],
  ["ll", "≪"],
  ["gg", "≫"],
  ["equiv", "≡"],
  ["not\\equiv", "≢"],
  ["approx", "≈"],
  ["not\\approx", "≉"],
  ["approxeq", "≊"],
  ["cong", "≅"],
  ["ncong", "≇"],
  ["sim", "∼"],
  ["nsim", "≁"],
  ["simeq", "≃"],
  ["not\\simeq", "≄"],
  ["asymp", "≍"],
  ["doteq", "≐"],
  ["doteqdot", "≑"],
  ["circeq", "≗"],
  ["triangleq", "≜"],
  ["propto", "∝"],
  ["mid", "∣"],
  ["nmid", "∤"],
  ["parallel", "∥"],
  ["nparallel", "∦"],
  ["prec", "≺"],
  ["succ", "≻"],
  ["preceq", "⪯"],
  ["succeq", "⪰"],
  ["preccurlyeq", "≼"],
  ["succcurlyeq", "≽"],
  ["trianglelefteq", "⊴"],
  ["trianglerighteq", "⊵"],
  ["vartriangleleft", "⊲◁"],
  ["vartriangleright", "⊳▷"],
  ["bowtie", "⋈"],
  ["models", "⊧"],
  ["between", "≬"],
  // Operations.
  ["times", "×"],
  ["div", "÷"],
  ["cdot", "·⋅"],
  ["circ", "∘"],
  ["bullet", "•∙"],
  ["ast", "∗"],
  ["star", "⋆"],
  ["bigstar", "★"],
  ["pm", "±"],
  ["mp", "∓"],
  ["oplus", "⊕"],
  ["ominus", "⊖"],
  ["otimes", "⊗"],
  ["oslash", "⊘"],
  ["odot", "⊙"],
  ["boxplus", "⊞"],
  ["boxminus", "⊟"],
  ["boxtimes", "⊠"],
  ["boxdot", "⊡"],
  ["wr", "≀"],
  ["amalg", "⨿"],
  ["ltimes", "⋉"],
  ["rtimes", "⋊"],
  ["dagger", "†"],
  ["ddagger", "‡"],
  ["sum", "∑"],
  ["prod", "∏"],
  ["coprod", "∐"],
  ["int", "∫"],
  ["oint", "∮"],
  ["bigoplus", "⨁"],
  ["bigotimes", "⨂"],
  ["partial", "∂"],
  ["nabla", "∇"],
  ["infty", "∞"],
  ["surd", "√"],
  ["angle", "∠"],
  ["triangle", "△"],
  ["triangledown", "▽"],
  // Brackets.
  ["langle", "⟨〈"],
  ["rangle", "⟩〉"],
  ["lfloor", "⌊"],
  ["rfloor", "⌋"],
  ["lceil", "⌈"],
  ["rceil", "⌉"],
  ["ulcorner", "⌜"],
  ["urcorner", "⌝"],
  ["llcorner", "⌞"],
  ["lrcorner", "⌟"],
  ["Vert", "‖"],
  // Letters.
  ["alpha", "α"],
  ["beta", "β"],
  ["gamma", "γ"],
  ["delta", "δ"],
  ["varepsilon", "ε"],
  ["epsilon", "ϵ"],
  ["zeta", "ζ"],
  ["eta", "η"],
  ["theta", "θ"],
  ["vartheta", "ϑ"],
  ["iota", "ι"],
  ["kappa", "κ"],
  ["lambda", "λ"],
  ["mu", "μµ"],
  ["nu", "ν"],
  ["xi", "ξ"],
  ["pi", "π"],
  ["varpi", "ϖ"],
  ["rho", "ρ"],
  ["varrho", "ϱ"],
  ["sigma", "σ"],
  ["varsigma", "ς"],
  ["tau", "τ"],
  ["upsilon", "υ"],
  ["varphi", "φ"],
  ["phi", "ϕ"],
  ["chi", "χ"],
  ["psi", "ψ"],
  ["omega", "ω"],
  ["Gamma", "Γ"],
  ["Delta", "Δ∆"],
  ["Theta", "Θ"],
  ["Lambda", "Λ"],
  ["Xi", "Ξ"],
  ["Pi", "Π"],
  ["Sigma", "Σ"],
  ["Upsilon", "Υ"],
  ["Phi", "Φ"],
  ["Psi", "Ψ"],
  ["Omega", "Ω"],
  ["ell", "ℓ"],
  ["hbar", "ℏ"],
  ["Re", "ℜ"],
  ["Im", "ℑ"],
  ["ldots", "…"],
  ["cdots", "⋯"],
  ["prime", "′"],
];

/** Symbols written otherwise than as one command. */
const WRITTEN: Array<[string, string]> = [
  // LaTeX's own characters.
  ["\\", "\\backslash"],
  ["{", "\\{"],
  ["}", "\\}"],
  ["#", "\\#"],
  ["%", "\\%"],
  ["&", "\\mathbin{\\&}"],
  ["$", "\\$"],
  ["_", "\\_"],
  ["^", "\\mathbin{\\hat{\\ }}"],
  ["~", "\\sim"],
  ['"', "\\mathord{\\textnormal{\\textquotedbl}}"],
  ["`", "\\mathord{\\textnormal{\\textasciigrave}}"],
  ["-", "-"],
  ["−", "-"],
  ["–", "\\mathbin{\\textnormal{\\textendash}}"],
  ["—", "\\mathbin{\\textnormal{\\textemdash}}"],
  // Two characters set close, as stmaryrd's are.
  ["⟦", "\\mathopen{[\\mkern-3.5mu[}"],
  ["⟧", "\\mathclose{]\\mkern-3.5mu]}"],
  ["⟪", "\\mathopen{\\langle\\mkern-5mu\\langle}"],
  ["⟫", "\\mathclose{\\rangle\\mkern-5mu\\rangle}"],
  ["⟚", "\\mathrel{\\dashv\\vdash}"],
  ["≔", "\\mathrel{:=}"],
  ["≕", "\\mathrel{=:}"],
  ["⩴", "\\mathrel{::=}"],
  ["≝", "\\mathrel{\\overset{\\textnormal{def}}{=}}"],
  ["≟", "\\mathrel{\\overset{?}{=}}"],
  ["≋", "\\mathrel{\\overset{\\sim}{\\approx}}"],
  ["″", "\\prime\\prime"],
  // Written in ASCII, as Typst math reads them too.
  ["->", "\\rightarrow"],
  ["<-", "\\leftarrow"],
  ["<->", "\\leftrightarrow"],
  ["=>", "\\Rightarrow"],
  ["<=>", "\\Leftrightarrow"],
  ["==>", "\\Longrightarrow"],
  ["<==", "\\Longleftarrow"],
  ["<==>", "\\Longleftrightarrow"],
  ["-->", "\\longrightarrow"],
  ["<--", "\\longleftarrow"],
  ["<-->", "\\longleftrightarrow"],
  ["|->", "\\mapsto"],
  ["!=", "\\neq"],
  ["<=", "\\leq"],
  [">=", "\\geq"],
  [":=", "\\mathrel{:=}"],
  ["::=", "\\mathrel{::=}"],
  ["...", "\\ldots"],
  ["<<", "\\ll"],
  [">>", "\\gg"],
];

const SYMBOLS = new Map<string, string>([
  ...COMMANDS.flatMap(([command, symbols]) =>
    [...symbols].map((s) => [s, `\\${command}`] as [string, string]),
  ),
  ...WRITTEN,
]);

/** The symbols there's a command for (tests set each of them). */
export const KNOWN_SYMBOLS: readonly string[] = [...SYMBOLS.keys()];

/** A letter of a mathematical alphabet (𝒜, 𝔹, 𝑥), by its command. */
function alphabet(char: string): string | null {
  const base = char.normalize("NFKC");
  if (base === char || !/^[A-Za-z0-9]$/.test(base)) return null;
  const at = char.codePointAt(0) ?? 0;
  const upper = /[A-Z]/.test(base);
  // Letterlike symbols (ℬ, ℝ, ℭ), and the alphabets in the plane of them.
  if ("ℬℰℱℋℐℒℳℛ".includes(char)) return `\\mathcal{${base}}`;
  if ("ℂℍℕℙℚℝℤ".includes(char)) return `\\mathbb{${base}}`;
  if ("ℭℌℨ".includes(char)) return `\\mathfrak{${base}}`;
  // TeX's calligraphic letters are capitals only: sans serif, so that one
  // isn't taken for the italic letter.
  if ("ℯℊℴ".includes(char)) return `\\mathsf{${base}}`;
  if (at < 0x1d400 || at > 0x1d7ff) return null;
  const styles: Array<[number, string]> = [
    [0x1d433, "mathbf"],
    [0x1d467, ""],
    [0x1d49b, "boldsymbol"],
    [0x1d503, upper ? "mathcal" : "mathsf"],
    [0x1d537, "mathfrak"],
    [0x1d56b, upper ? "mathbb" : "mathbf"],
    [0x1d59f, "mathfrak"],
    [0x1d66f, "mathsf"],
    [0x1d6a3, "mathtt"],
    [0x1d7d7, "mathbf"],
    [0x1d7e1, "mathbf"],
    [0x1d7f5, "mathsf"],
    [0x1d7ff, "mathtt"],
  ];
  const style = styles.find(([last]) => at <= last)?.[1];
  return style ? `\\${style}{${base}}` : base;
}

const code = (char: string) =>
  (char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");

/** One character of text: escaped, or by its command, or `\viennachar`. */
function textChar(char: string): string {
  const own: Record<string, string> = {
    "\\": "\\textbackslash{}",
    "~": "\\textasciitilde{}",
    "^": "\\textasciicircum{}",
  };
  if (own[char]) return own[char];
  if (/[{}#%&$_]/.test(char)) return `\\${char}`;
  if (/\s/.test(char)) return " ";
  if (/[\x20-\x7e]/.test(char)) return char;
  // Letters, accents and punctuation of text, as they are.
  if (/[\p{Script=Latin}\p{M}\u2010-\u201f]/u.test(char)) {
    if (!alphabet(char)) return char;
  }
  const math = SYMBOLS.get(char) ?? alphabet(char);
  if (math) return `\\ensuremath{${math}}`;
  return /\p{C}/u.test(char) ? "" : `\\viennachar{${code(char)}}`;
}

/** Text as LaTeX text: a theorem's comment, a name. */
export const latexText = (text: string) => [...text].map(textChar).join("");

/** Notation, a bracket, a number or punctuation. */
function symbol(text: string): string {
  if (/^\p{N}+$/u.test(text)) return latexText(text);
  const known = SYMBOLS.get(text);
  if (known) return known;
  if ([...text].length === 1) {
    if (/[\x20-\x7e]/.test(text)) return text;
    const styled = alphabet(text);
    if (styled) return styled;
    // An operator or an arrow has space around it; another sign hasn't.
    return `\\${/\p{Sm}/u.test(text) ? "mathrel" : "mathord"}{${latexText(text)}}`;
  }
  // Several characters no one command is for: together, as an operator.
  return `\\mathrel{\\textnormal{${latexText(text)}}}`;
}

/** A term's name: upright, with an operator's spacing when long. */
const word = (text: string) =>
  [...text].length === 1
    ? /[A-Za-z]/.test(text)
      ? `\\mathrm{${text}}`
      : symbol(text)
    : `\\operatorname{\\textnormal{${latexText(text)}}}`;

function name(text: string, as: "term" | "variable"): string {
  if ([...text].length === 1) return symbol(text);
  if (as === "term") return word(text);
  const indexed = /^(\p{L})(\p{N}+)$/u.exec(text);
  if (indexed)
    return `{${symbol(indexed[1] as string)}}_{${latexText(indexed[2] as string)}}`;
  const primed = /^(\p{L})('+)$/u.exec(text);
  if (primed) return `{${symbol(primed[1] as string)}}${primed[2]}`;
  return isWord(text)
    ? `\\mathord{\\textnormal{\\itshape ${latexText(text)}}}`
    : `\\mathord{\\textnormal{${latexText(text)}}}`;
}

/** Statements in LaTeX's markup. */
export const LATEX: MathStyle = { word, name, symbol, thin: "\\," };
