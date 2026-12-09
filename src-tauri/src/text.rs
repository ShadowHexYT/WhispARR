//! Turns raw whisper output into the text that gets typed: snippets, dictionary,
//! spoken punctuation, list formatting and the per-app style. No AI, just rules.

use crate::store::{DictionaryEntry, Snippet};
use once_cell::sync::Lazy;
use regex::{Captures, Regex};

pub struct Options<'a> {
    pub dictionary: &'a [DictionaryEntry],
    pub snippets: &'a [Snippet],
    pub style: &'a str,
    pub smart_formatting: bool,
    pub spoken_punctuation: bool,
    pub filter_profanity: bool,
}

pub struct Output {
    pub text: String,
    pub snippets_used: Vec<String>,
}

fn re(p: &str) -> Regex {
    Regex::new(p).expect("valid regex")
}

fn escape(s: &str) -> String {
    regex::escape(s)
}

static CUES: Lazy<Regex> = Lazy::new(|| re(r"\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|[♪♫]+|\*[^*]+\*"));
static SPACES: Lazy<Regex> = Lazy::new(|| re(r"[ \t]{2,}"));

/// Things whisper says when it hears silence or noise.
const HALLUCINATIONS: &[&str] = &[
    "thank you", "thanks for watching", "thank you for watching", "you", "bye", "silence", "blank audio",
    "no speech", "music", "subtitles by the amara org community", "please subscribe", "so", "okay",
];

pub fn clean_raw(raw: &str) -> String {
    let s = CUES.replace_all(raw, " ");
    let s = SPACES.replace_all(s.trim(), " ").to_string();
    let simple: String = s
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() || c == ' ' { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if simple.is_empty() || HALLUCINATIONS.contains(&simple.as_str()) {
        return String::new();
    }
    s
}

pub fn process(raw: &str, o: &Options) -> Output {
    let mut text = clean_raw(raw);
    if text.is_empty() {
        return Output { text, snippets_used: vec![] };
    }

    // 1. Snippets become placeholders so later steps never touch their text.
    let mut used = vec![];
    let mut snippet_texts: Vec<String> = vec![];
    let mut sorted: Vec<&Snippet> = o.snippets.iter().filter(|s| !s.cue.trim().is_empty()).collect();
    sorted.sort_by_key(|s| std::cmp::Reverse(s.cue.len()));
    for s in sorted {
        let words: Vec<String> = s.cue.split_whitespace().map(escape).collect();
        let pat = re(&format!(r"(?i)\b{}\b[.!?,]?", words.join(r"[\s,.-]+")));
        if pat.is_match(&text) {
            let idx = snippet_texts.len();
            snippet_texts.push(s.text.clone());
            used.push(s.id.clone());
            text = pat.replace_all(&text, format!("\u{E000}{idx}\u{E001}").as_str()).to_string();
        }
    }

    // 2. Dictionary.
    text = apply_dictionary(&text, o.dictionary);

    // 3. Spoken punctuation ("comma", "question mark").
    if o.spoken_punctuation && o.style != "code" {
        text = spoken_punctuation(&text);
    }

    // 4. Code mode or prose formatting.
    if o.style == "code" {
        text = code_formatting(&text);
    } else if o.smart_formatting {
        text = smart_formatting(&text);
    }

    if o.filter_profanity {
        text = profanity(&text);
    }

    text = apply_style(&text, o.style);

    // 5. Put snippets back.
    for (i, s) in snippet_texts.iter().enumerate() {
        text = text.replace(&format!("\u{E000}{i}\u{E001}"), s);
    }
    // A snippet said on its own should be pasted exactly.
    let trimmed = text.trim().trim_end_matches(['.', '!', '?']).to_string();
    if snippet_texts.len() == 1 && trimmed == snippet_texts[0].trim_end_matches(['.', '!', '?']) {
        text = snippet_texts[0].clone();
    }

    Output { text: text.trim().to_string(), snippets_used: used }
}

// ---------- dictionary ----------

fn norm(s: &str) -> String {
    s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect()
}

fn levenshtein(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            let cost = if a[i - 1] == b[j - 1] { 0 } else { 1 };
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost);
        }
        prev = cur;
    }
    prev[b.len()]
}

fn allowed_distance(len: usize) -> usize {
    if len >= 12 {
        3
    } else if len >= 8 {
        2
    } else if len >= 5 {
        1
    } else {
        0
    }
}

fn fuzzy_match<'a>(word: &str, terms: &'a [String]) -> Option<&'a String> {
    let w = norm(word);
    if w.is_empty() {
        return None;
    }
    let mut best: Option<(&String, usize)> = None;
    for t in terms {
        let n = norm(t);
        if n.is_empty() {
            continue;
        }
        if n == w {
            return Some(t);
        }
        let allow = allowed_distance(n.len());
        if allow == 0 || n.chars().next() != w.chars().next() || n.len().abs_diff(w.len()) > allow {
            continue;
        }
        let d = levenshtein(&w, &n);
        if d <= allow && best.map(|b| d < b.1).unwrap_or(true) {
            best = Some((t, d));
        }
    }
    best.map(|b| b.0)
}

static WORD: Lazy<Regex> = Lazy::new(|| re(r"[\p{L}\p{N}][\p{L}\p{N}'-]*"));

pub fn apply_dictionary(text: &str, dict: &[DictionaryEntry]) -> String {
    let mut out = text.to_string();
    let mut single_terms: Vec<String> = vec![];
    for e in dict {
        let term = e.term.trim();
        if term.is_empty() {
            continue;
        }
        let words: Vec<String> = term.split_whitespace().map(escape).collect();
        let pat = re(&format!(r"(?i)\b{}\b", words.join(r"[\s,-]+")));
        match e.replacement.as_deref().map(str::trim).filter(|r| !r.is_empty()) {
            Some(rep) => {
                out = pat.replace_all(&out, regex::NoExpand(rep)).to_string();
            }
            None => {
                // Fix casing and spacing to the saved spelling ("open ai" -> "OpenAI").
                out = pat.replace_all(&out, regex::NoExpand(term)).to_string();
                let squashed = norm(term);
                if term.contains(' ') || squashed.len() < 4 {
                    continue;
                }
                single_terms.push(term.to_string());
            }
        }
    }
    if single_terms.is_empty() {
        return out;
    }
    WORD.replace_all(&out, |c: &Captures| {
        let w = &c[0];
        fuzzy_match(w, &single_terms).cloned().unwrap_or_else(|| w.to_string())
    })
    .to_string()
}

/// Words handed to whisper as a spelling hint.
pub fn prompt_from_dictionary(dict: &[DictionaryEntry]) -> String {
    let mut terms: Vec<&str> = dict
        .iter()
        .map(|e| e.replacement.as_deref().filter(|r| !r.trim().is_empty()).unwrap_or(&e.term))
        .filter(|t| !t.contains('\n') && t.len() < 40)
        .collect();
    terms.truncate(60);
    if terms.is_empty() {
        String::new()
    } else {
        format!("{}.", terms.join(", "))
    }
}

// ---------- punctuation and formatting ----------

static SPOKEN: Lazy<Vec<(Regex, &'static str)>> = Lazy::new(|| {
    [
        ("exclamation (?:mark|point)", "!"),
        ("question mark", "?"),
        ("full stop", "."),
        ("period", "."),
        ("comma", ","),
        ("semicolon", ";"),
        ("colon", ":"),
        ("open (?:paren|parenthesis)", "("),
        ("close (?:paren|parenthesis)", ")"),
        ("open quote", "\""),
        ("(?:close|end) quote", "\""),
        ("ellipsis", "…"),
    ]
    .iter()
    .map(|(p, s)| (re(&format!(r"(?i)[,.]?\s*\b{p}\b[,.]?")), *s))
    .collect()
});

static LITERAL_CUE: Lazy<Regex> = Lazy::new(|| re(r"(?i)\b(?:word|literally|say|says|said|called|named|the)\s*$"));

pub fn spoken_punctuation(text: &str) -> String {
    let mut out = text.to_string();
    for (pat, sym) in SPOKEN.iter() {
        let mut result = String::new();
        let mut last = 0;
        for m in pat.find_iter(&out) {
            let before = &out[..m.start()];
            result.push_str(&out[last..m.start()]);
            // "the word comma", "a comma" stay as words.
            if LITERAL_CUE.is_match(before) || before.trim().is_empty() && !matches!(*sym, "(" | "\"") {
                result.push_str(m.as_str());
            } else {
                result.push_str(sym);
                result.push(' ');
            }
            last = m.end();
        }
        result.push_str(&out[last..]);
        out = result;
    }
    tidy(&out)
}

static SPACE_BEFORE_PUNCT: Lazy<Regex> = Lazy::new(|| re(r"\s+([,.;:!?)…])"));
static SPACE_AFTER_OPEN: Lazy<Regex> = Lazy::new(|| re(r"([(])\s+"));
static DOUBLE_PUNCT: Lazy<Regex> = Lazy::new(|| re(r"([,.;:!?])[,.]+"));
static QUOTE_INNER: Lazy<Regex> = Lazy::new(|| re(r#""\s+([^"]*?)\s*""#));

fn tidy(s: &str) -> String {
    let s = SPACE_BEFORE_PUNCT.replace_all(s, "$1");
    let s = SPACE_AFTER_OPEN.replace_all(&s, "$1");
    let s = DOUBLE_PUNCT.replace_all(&s, "$1");
    let s = QUOTE_INNER.replace_all(&s, "\"$1\"");
    SPACES.replace_all(&s, " ").trim().to_string()
}

static NEW_PARA: Lazy<Regex> = Lazy::new(|| re(r"(?i)[,.]?\s*\bnew paragraph\b[,.]?\s*"));
static NEW_LINE: Lazy<Regex> = Lazy::new(|| re(r"(?i)[,.]?\s*\bnew line\b[,.]?\s*"));
static BULLET: Lazy<Regex> = Lazy::new(|| re(r"(?i)[,.]?\s*\b(?:bullet point|next bullet|bullet)\b[,.]?\s*"));
static NUMBERED: Lazy<Regex> =
    Lazy::new(|| re(r"(?i)[,.]?\s*\b(?:number|item|point)\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\b[,.:]?\s*"));
static SENTENCE_START: Lazy<Regex> = Lazy::new(|| re(r"(^|[.!?]\s+|\n\s*(?:- |\d+\. )?)(\p{Ll})"));
static STANDALONE_I: Lazy<Regex> = Lazy::new(|| re(r"\bi\b"));

fn number_word(w: &str) -> String {
    match w.to_lowercase().as_str() {
        "one" => "1", "two" => "2", "three" => "3", "four" => "4", "five" => "5",
        "six" => "6", "seven" => "7", "eight" => "8", "nine" => "9", "ten" => "10",
        other => return other.to_string(),
    }
    .to_string()
}

pub fn smart_formatting(text: &str) -> String {
    let mut s = NEW_PARA.replace_all(text, "\n\n").to_string();
    s = NEW_LINE.replace_all(&s, "\n").to_string();
    s = BULLET.replace_all(&s, "\n- ").to_string();
    s = NUMBERED.replace_all(&s, |c: &Captures| format!("\n{}. ", number_word(&c[1]))).to_string();
    let lines: Vec<String> = s
        .split('\n')
        .map(|l| {
            let l = l.trim();
            // List items don't end with a period.
            if l.starts_with("- ") || l.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false) && l.contains(". ") {
                l.trim_end_matches('.').to_string()
            } else {
                l.to_string()
            }
        })
        .collect();
    let mut s = lines.join("\n");
    while s.contains("\n\n\n") {
        s = s.replace("\n\n\n", "\n\n");
    }
    s = s.trim_matches('\n').to_string();
    s = STANDALONE_I.replace_all(&s, "I").to_string();
    s = SENTENCE_START.replace_all(&s, |c: &Captures| format!("{}{}", &c[1], c[2].to_uppercase())).to_string();
    s
}

const CODE_WORDS: &[(&str, &str)] = &[
    ("dot dot", ".."), ("dash dash", "--"), ("double dash", "--"), ("forward slash", "/"), ("back slash", "\\"),
    ("backslash", "\\"), ("slash", "/"), ("underscore", "_"), ("hyphen", "-"), ("dot", "."), ("colon", ":"),
    ("semicolon", ";"), ("comma", ","), ("equals", "="), ("plus", "+"), ("asterisk", "*"), ("pipe", "|"),
    ("backtick", "`"), ("open bracket", "["), ("close bracket", "]"), ("open brace", "{"), ("close brace", "}"),
    ("open paren", "("), ("close paren", ")"), ("open parenthesis", "("), ("close parenthesis", ")"),
    ("double quote", "\""), ("single quote", "'"), ("quote", "\""), ("arrow", "=>"), ("hash", "#"),
    ("dollar sign", "$"), ("at sign", "@"), ("ampersand", "&"), ("tilde", "~"),
];

static CODE_PATTERNS: Lazy<Vec<(Regex, &'static str)>> = Lazy::new(|| {
    let mut v: Vec<&(&str, &str)> = CODE_WORDS.iter().collect();
    v.sort_by_key(|(w, _)| std::cmp::Reverse(w.len()));
    v.into_iter().map(|(w, s)| (re(&format!(r"(?i)\s*\b{}\b\s*", escape(w))), *s)).collect()
});
static CODE_FILES: Lazy<Vec<(Regex, &'static str)>> = Lazy::new(|| {
    vec![
        (re(r"(?i)\bpackage\.?\s*json\b"), "package.json"),
        (re(r"(?i)\bread\s?me\b"), "README"),
        (re(r"(?i)\bgit\s?ignore\b"), ".gitignore"),
        (re(r"(?i)\bjava script\b"), "JavaScript"),
        (re(r"(?i)\btype script\b"), "TypeScript"),
    ]
});

pub fn code_formatting(text: &str) -> String {
    let mut s = text.trim().trim_end_matches('.').to_string();
    for (pat, sym) in CODE_PATTERNS.iter() {
        s = pat.replace_all(&s, regex::NoExpand(sym)).to_string();
    }
    for (pat, rep) in CODE_FILES.iter() {
        s = pat.replace_all(&s, regex::NoExpand(rep)).to_string();
    }
    // Whisper adds sentence punctuation that code doesn't want.
    s = s.replace(". ", " ").replace(", ", " ");
    SPACES.replace_all(&s, " ").trim().to_string()
}

static PROFANITY: Lazy<Regex> = Lazy::new(|| {
    re(r"(?i)\b(?:fuck(?:ing|ed|er|ers)?|shit(?:ty|ting|ted|s)?|bitch(?:es)?|asshole(?:s)?|damn|crap|bastard(?:s)?|dick(?:head|heads)?|piss(?:ed|ing)?)\b")
});

pub fn profanity(text: &str) -> String {
    let s = PROFANITY.replace_all(text, |c: &Captures| {
        let w = &c[0];
        let mut out = String::new();
        out.push_str(&w[..1]);
        out.push_str(&"*".repeat(w.chars().count() - 1));
        out
    });
    s.to_string()
}

// ---------- per-app style ----------

static TRAILING_PERIOD: Lazy<Regex> = Lazy::new(|| re(r"\.\s*$"));
static SENTENCE_PERIOD: Lazy<Regex> = Lazy::new(|| re(r"\.(\s+)(\p{Lu})"));

pub fn apply_style(text: &str, style: &str) -> String {
    let t = text.trim();
    if t.is_empty() {
        return String::new();
    }
    match style {
        "formal" => {
            let mut s = t.to_string();
            if let Some(first) = s.chars().next() {
                if first.is_lowercase() {
                    s = first.to_uppercase().collect::<String>() + &s[first.len_utf8()..];
                }
            }
            let last_line = s.lines().last().unwrap_or("");
            let is_list = last_line.starts_with("- ") || last_line.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false);
            if !is_list && !s.ends_with(['.', '!', '?', ':', '"', ')', '…']) {
                s.push('.');
            }
            s
        }
        "casual" => TRAILING_PERIOD.replace(t, "").to_string(),
        "very-casual" => {
            let s = TRAILING_PERIOD.replace(t, "").to_string();
            let s = SENTENCE_PERIOD.replace_all(&s, |c: &Captures| format!(",{}{}", &c[1], c[2].to_lowercase())).to_string();
            let mut chars = s.chars();
            match chars.next() {
                // Keep "I" and acronyms like "API" capitalised.
                Some(f) if f.is_uppercase() && !s.starts_with("I ") && !chars.next().map(|c| c.is_uppercase()).unwrap_or(false) => {
                    f.to_lowercase().collect::<String>() + &s[f.len_utf8()..]
                }
                _ => s,
            }
        }
        _ => t.to_string(),
    }
}

pub fn word_count(text: &str) -> u32 {
    text.split_whitespace().filter(|w| w.chars().any(|c| c.is_alphanumeric())).count() as u32
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;

    fn opts<'a>(d: &'a [DictionaryEntry], s: &'a [Snippet], style: &'a str) -> Options<'a> {
        Options { dictionary: d, snippets: s, style, smart_formatting: true, spoken_punctuation: true, filter_profanity: false }
    }

    #[test]
    fn hallucination_is_empty() {
        assert_eq!(process(" Thank you.", &opts(&[], &[], "formal")).text, "");
        assert_eq!(process("[BLANK_AUDIO]", &opts(&[], &[], "formal")).text, "");
    }

    #[test]
    fn styles() {
        assert_eq!(apply_style("Sounds good. See you then.", "casual"), "Sounds good. See you then");
        assert_eq!(apply_style("Sounds good. See you then.", "very-casual"), "sounds good, see you then");
        assert_eq!(apply_style("sounds good", "formal"), "Sounds good.");
        assert_eq!(apply_style("Is it done?", "casual"), "Is it done?");
    }

    #[test]
    fn snippet_expands() {
        let s = vec![Snippet { id: "1".into(), cue: "my email".into(), text: "hunter@example.com".into(), created_at: Utc::now(), uses: 0 }];
        let out = process("Send it to my email.", &opts(&[], &s, "casual"));
        assert_eq!(out.text, "Send it to hunter@example.com");
        assert_eq!(process("My email.", &opts(&[], &s, "formal")).text, "hunter@example.com");
    }

    #[test]
    fn dictionary_fixes_spelling() {
        let d = vec![
            DictionaryEntry { id: "1".into(), term: "WhispARR".into(), replacement: None, created_at: Utc::now() },
            DictionaryEntry { id: "2".into(), term: "brb".into(), replacement: Some("be right back".into()), created_at: Utc::now() },
        ];
        assert_eq!(apply_dictionary("I love whisparr, brb", &d), "I love WhispARR, be right back");
        assert_eq!(apply_dictionary("I love Whispar", &d), "I love WhispARR");
    }

    #[test]
    fn lists_and_punctuation() {
        let out = process("groceries new line bullet eggs bullet milk", &opts(&[], &[], "formal"));
        assert_eq!(out.text, "Groceries\n- Eggs\n- Milk");
        let out = process("is it ready question mark", &opts(&[], &[], "formal"));
        assert_eq!(out.text, "Is it ready?");
    }

    #[test]
    fn code_mode() {
        assert_eq!(code_formatting("open package dot json."), "open package.json");
        assert_eq!(code_formatting("src forward slash main dot rs"), "src/main.rs");
    }
}
